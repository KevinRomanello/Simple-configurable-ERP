# Istruzioni: i conti del registro come lista, e i colori dei menù cambiati dal menù

**Stato: parte A fatta il 1° dicembre 2026** (i conti come lista: [registro-di-cassa.md](registro-di-cassa.md), §4 «I conti»; il resoconto in [collaudo.md](collaudo.md)); **la parte B è da fare.** Chiesto dall'utente il 1° dicembre 2026. Questo file è fatto per un'altra chat: cosa fare, dove, in che ordine, come provare. Quando è finito si toglie (con la sua riga in [README.md](README.md) e in [todo.md](todo.md)) e quello che descrive resta nei documenti stabili (§7).

**Da leggere prima:** [CLAUDE.md](../CLAUDE.md), questo file, [registro-di-cassa.md](registro-di-cassa.md), [etichette.md](etichette.md). Le due parti sono indipendenti: si possono fare in due momenti, in quest'ordine.

## 1. Cosa ha chiesto l'utente

> «i "conti" quindi tipo cassa banca paypal devo essere parametrici cioè devo poterne aggiungere a piacimento perché se ne apriamo un altro devo poterlo aggiungere senza far esplodere nulla. e poi altra cosa vorrei che i menù selezionabili siano colorati e che possa cambiare il colore, come il foglio excel»

Dai messaggi precedenti restano validi: il colore è **solo dell'etichetta**, non della cella intera; **per ora i colori li cambia l'admin**; la palette è fissa (12 colori leggibili in chiaro e scuro).

**La regola 5 (prima il piano):** questo file è il piano. L'utente deve aver dato il via in chat; se non l'ha fatto, riassumi in poche righe e chiedi. Le scelte segnate con **▸** sono proposte non ancora confermate: se l'utente non dice altro si fa così, ma vanno nominate nel riassunto iniziale.

---

# Parte A: i conti del registro

## 2. Com'è oggi (verificato il 1° dicembre 2026, `HEAD` 0091aae)

I conti sono **tre valori nel codice**: `CASH_ACCOUNTS = ["cash", "bank", "paypal"]` in `packages/calc/src/register.ts`, e da lì il tipo `CashAccount`, un **enum di Postgres** (`cash_account`, usato da `cash_entry.account` e `cash_opening.account`), gli schemi Zod e le pagine. Dove sono scritti:

| Dove | Cosa |
| --- | --- |
| `packages/calc/src/register.ts` | `CASH_ACCOUNTS`, `CashAccount`, `Balances = Record<CashAccount, number>`, `zeroBalances()`, **`totalOf = cash + bank`** (Paypal resta fuori) |
| `packages/calc/src/statement.ts` | solo il tipo: il rendiconto conta **tutti** i conti |
| `apps/api/src/db/schema/treasury.ts` | `cashAccountEnum`, le due colonne `account` |
| `modules/treasury/cash.schema.ts` | `account = z.enum(CASH_ACCOUNTS)`; `yearInput` con `cash`, `bank`, `paypal` a mano; lo schema dell'apertura del foglio (riga ~83) con i tre a mano |
| `modules/treasury/cash.service.ts` | `typed`, `addYear`, `gapOf`, `totalOf` |
| `modules/treasury/cash-import.service.ts` | `outsideEffect`, `sheetBalances`, `setOpenings` |
| `modules/treasury/treasury.contract.ts` | l'etichetta `account`, `fixed` con nome e colore dei tre |
| `bridges/treasury-budget/treasury-budget.schema.ts` e `.contract.ts` | `z.enum(CASH_ACCOUNTS)`; il BANK di CASH FLOW è `totalOf` |
| sito `modules/treasury/` | `types.ts` (unione), `accounts.ts` (`ACCOUNTS`, `useAccounts`), `registerSort.ts`, `NewYear.tsx` (`YearDraft` con i tre), `CashImport.tsx` (`ACCOUNT_NAME`), `cashSheet.ts`, `CashRegisterPage.tsx`, `MovementRow.tsx`, `HomeBalances.tsx` |
| sito `bridges/treasury-budget/` | `PayForm.tsx`, `ReceiveInflow.tsx` (partono da `"bank"`), `types.ts`, `api.ts` |

**Un difetto da correggere qui:** `cashSheet.ts`, riga ~120, dà a un gruppo di colonne con un titolo sconosciuto il conto per posizione, e dal quarto in poi **Paypal**: `label(c) ?? ACCOUNTS_IN_ORDER[i] ?? "paypal"`. Il giorno che il foglio avrà un quarto conto, i suoi movimenti finirebbero in Paypal senza avvisi.

## 3. Come deve diventare

- I conti sono una **lista di Settings › Register**, «Accounts», accanto a Voci e metodi: nome, ordine, colore, **«Counts in the total»**, **chiuso**.
- ▸ Li tiene la **tesoreria e gli admin** (`canManageCash`), come Voci e metodi; il colore resta dell'admin.
- **Aggiungere** un conto non tocca niente di ciò che c'è: compare in CASH REGISTER, in «New movement», in TO PAY, nei saldi di HOME, in «New year» e nell'import.
- **Rinominare** non tocca i movimenti. **Riordinare** cambia l'ordine delle colonne.
- **Togliere** si può solo se non ha movimenti né saldi scritti. Se è usato si **chiude**: non si può più scegliere per un movimento nuovo, le sue colonne spariscono dai periodi in cui non ha né movimenti né saldo, e i movimenti vecchi restano come sono.
- **«Counts in the total»** decide se il conto entra in «Totale», nel Progressivo cumulato e nel **BANK di CASH FLOW**. Oggi: Cassa e Banca sì, Paypal no. ▸ Un conto nuovo parte **sì**. Cambiarlo cambia il BANK: il modulo lo dice prima di salvare.
- «Totale (cassa + banca)» diventa «Totale (<i nomi dei conti che contano>)», se sono al massimo tre; altrimenti «Totale».
- Il **conto proposto** in «New movement», Pay e «Mark as received» è ▸ quello dell'ultimo movimento dello stesso tipo, se è aperto, altrimenti il primo della lista. Oggi è `"bank"` scritto nel codice.

## 4. Come si fa

### 4.1 La scelta tecnica
Il conto resta identificato da una **chiave di testo** (`cash`, `bank`, `paypal`, e per i nuovi una chiave fatta dal nome, che **non cambia mai** anche se il conto si rinomina). Così restano uguali le forme dell'API (`balances` per chiave), le righe dello storico e quasi tutte le prove: cambia solo che le chiavi non sono più tre. Non usare l'id numerico: costringerebbe a riscrivere risposte e prove senza guadagno.

### 4.2 Database (migrazione dopo l'ultima, oggi `0047`)
```ts
/** The accounts the team's money is kept in. `key` is what the movements hold and never changes; the name does. */
export const cashAccount = pgTable("cash_account", {
  id: id(),
  key: text().notNull().unique(),
  name: text().notNull(),
  position: integer().notNull(),
  /** It is part of the total of the register and of the BANK of CASH FLOW. */
  inTotal: boolean().notNull().default(true),
  /** Not offered any more: its movements stay. */
  closed: boolean().notNull().default(false),
}, (t) => [uniqueIndex("cash_account_name_uq").on(sql`lower(${t.name})`)]);
```
Le due colonne `account` diventano `text` con chiave esterna su `cash_account.key`. **Ordine obbligato nella migrazione** (scritta a mano, perché l'enum e la tabella avrebbero lo stesso nome `cash_account` e Postgres rifiuta):
1. `ALTER TABLE cash_entry ALTER COLUMN account TYPE text USING account::text;` e lo stesso per `cash_opening`;
2. `DROP TYPE cash_account;`
3. `CREATE TABLE cash_account …`;
4. le tre righe: `cash`/`CASSA`, `bank`/`BANCA` (contano), `paypal`/`PAYPAL` (non conta). Se un admin ha già rinominato un conto in «States», il nome è in `label` (`kind = 'account'`): prenderlo da lì e svuotare `label.name` di quelle righe;
5. le due chiavi esterne, **`DEFERRABLE INITIALLY IMMEDIATE`** (lo controlla `changes.routes.test.ts`);
6. il trigger dello storico, **dopo** le righe: `CREATE TRIGGER audit_cash_account AFTER INSERT OR UPDATE OR DELETE ON cash_account FOR EACH ROW EXECUTE FUNCTION audit_row();`

`drizzle-kit generate` può chiedere cose in modo interattivo e bloccarsi: in quel caso si scrivono a mano SQL e istantanea, come già fatto (cerca «drizzle-kit» in [collaudo.md](collaudo.md)); alla fine `generate` deve dire «No schema changes».

### 4.3 Calcolo (`packages/calc`, puro)
- `CashAccount = string`; `Balances = Record<string, number>`; sparisce `CASH_ACCOUNTS`.
- `zeroBalances(accounts: string[])`, `totalOf(balances, counted: string[])`; `registerTimeline`, `registerWindow`, `balancesAt` ricevono l'elenco delle chiavi. **Un conto senza movimenti c'è con 0**, non assente.
- Prove: i tre conti di prima danno gli stessi numeri; un quarto conto, con e senza «conta nel totale»; un conto senza movimenti; un saldo scritto per il conto nuovo a metà storia; `balancesAt` resta `null` senza saldi scritti.

### 4.4 Server (`modules/treasury`)
- `accounts.service.ts`: `listAccounts()` (ordine, `usedBy` = movimenti + saldi), `createAccount`, `updateAccount` (nome, `inTotal`, `closed`), `deleteAccount` (409 se usato), `orderAccounts`. Rotte `/accounts` come quelle di `/methods`.
- La chiave di un conto nuovo: il nome ridotto a lettere, cifre e trattini, con un numero in coda se c'è già; mai `cash`, `bank`, `paypal` di un conto tolto se restano righe di storico con quella chiave.
- **Validazione:** dove c'era `z.enum(CASH_ACCOUNTS)` ora `shortText(40)` nello schema e il controllo nel servizio (`assertAccount(tx, key)`: 400 «That account does not exist»; **409 se è chiuso** e il movimento è nuovo o cambia conto). Vale anche per il ponte: `assertAccount` esce da `treasury.public.ts` e si aggiorna l'elenco dei nomi pubblici in `architecture.test.ts`.
- `GET /register` e HOME danno anche `accounts` (chiave, nome, `inTotal`, `closed`), così la pagina disegna quelle colonne: quelli aperti, più quelli chiusi che nel periodo hanno un movimento o un saldo diverso da zero.
- `yearInput.openings` e l'apertura dell'import diventano `z.record(chiave, importo)` con le chiavi controllate.
- **BANK** (`treasury-budget.contract.ts`): `totalOf(held, i conti che contano)`; la lettura dei conti è una query piccola in più.
- **Etichette:** il tipo `account` passa da `fixed` a lista con `refs` per chiave (come `location`, che ha un ref diverso dall'id): nome dalla tabella, colore in `label` con chiave = **id** del conto. La migrazione sposta le righe di `label` di `account` dalla chiave all'id; chi non aveva un colore prende quello di partenza di oggi (verde, blu, viola).
- `treasury.undo.ts` (`tables`), `treasury.contract.ts` (`auditLabels`), `test/helpers.ts` (`resetData` rimette i tre conti, **con la stessa lista della migrazione**, in `defaults.ts`).

### 4.5 L'import dell'Excel
- `cashSheet.ts` non decide più il conto: per ogni gruppo Entrate/Uscite/Progressivo legge **il titolo sopra** e lo manda così com'è. Senza titolo o con un titolo doppio, il gruppo è un **problema segnalato** e le sue righe non si caricano: mai un conto per posizione.
- `previewImport` abbina i titoli ai conti per nome (come fa con le Voci: `normalizeText`, e «contiene», perché il foglio scrive «Cassa contanti»). I titoli che non trova li dà in `unknownAccounts`, e la pagina li fa **abbinare a un conto o creare**, come già fa con Voci e metodi sconosciuti. Finché ce n'è uno non abbinato non si può applicare.

### 4.6 Sito
- `accounts.ts`: `useAccounts()` legge i conti dal registro o da una query `["cash-accounts"]`; spariscono le unioni e gli elenchi scritti a mano. `ACCOUNT_NAME` di `CashImport.tsx` sparisce.
- `CashRegisterPage` e `MovementRow`: colonne dai conti ricevuti. **I `colSpan` scritti a mano (17, 6, 3…) vanno calcolati**: cercarli tutti (`RowAction colSpan`, riga vuota, riga del saldo). `MovementRow` è `memo`: la lista dei conti deve restare lo stesso oggetto (`useMemo`).
- `registerSort.ts` prende i conti come parametro.
- Settings › Register: pannello **Accounts** (`DataTable` con trascinamento, `CommitInput`, `colorColumn("account")`, spunte «Counts in the total» e «Closed», `DeleteButton`, `QuickAdd`). Cambiare «Counts in the total» chiede conferma dicendo che cambia il BANK di CASH FLOW.
- HOME e schede dei saldi: una scheda per conto aperto.

## 5. Prove e controllo della parte A
- **API:** permessi (403 a pm senza spunta, pm Sponsors, viewer); aggiungere, rinominare, riordinare, chiudere, togliere; nome doppio (maiuscole diverse) 409; togliere un conto con un movimento o un saldo 409; movimento su un conto inesistente 400 e su uno chiuso 409; un movimento vecchio su un conto chiuso si può ancora cambiare se il conto resta quello; pagamento da TO PAY e «Mark as received» su un conto nuovo; il BANK con «conta» acceso e spento; saldi e progressivi con quattro conti; import con un conto sconosciuto (abbinato, creato, rifiutato finché non lo è); Ctrl+Z su un conto aggiunto.
- **Motore:** §4.3. **Sito:** `cashSheet.test.ts` con quattro gruppi e con un gruppo senza titolo.
- **La prova che conta di più:** sul database di sviluppo, **prima e dopo la migrazione**, i saldi di ogni conto e il totale a fine di ogni anno e stagione, il BANK e il rendiconto devono essere **identici al centesimo**. Salvare i numeri in un file nella cartella temporanea (mai nel repository) e confrontarli.
- **Nel browser:** un conto di prova aggiunto, un movimento suo (poi tolti, con le loro righe di storico), le colonne, HOME, TO PAY, «New year», il telefono.

---

# Parte B: i colori dei menù, come nel foglio

## 6. Cosa manca a quello che c'è

Le etichette ci sono già ([etichette.md](etichette.md)): palette, tabella `label`, `SearchSelect` che mostra i colori, colonna COLOUR in Settings. Ma **le liste partono tutte senza colore** (nel database di sviluppo ne risultano scelti solo i tre delle priorità), e per sceglierlo bisogna andare in Settings. Nel foglio invece ogni voce ha un colore da subito e si cambia **dal menù stesso**. Quindi:

### 6.1 Ogni voce ha un colore da subito
- Una voce di una lista senza una scelta prende un colore **di partenza** dalla palette (esclusi grigio), in base alla sua chiave: sempre lo stesso, senza salvarlo. Lo fa il server in `listLabels()`, non il sito: `LabelKind` prende `auto?: true` per le liste (categorie, aliquote, priorità, Voci, metodi, conti, tipi, posti).
- «No colour» diventa una **scelta**: si salva come `none` (nuovo valore ammesso in `PUT /api/labels`, non nella palette). `null` torna a voler dire «quello di partenza».
- `listLabels()` deve quindi dare i valori **anche delle voci mai toccate**. Per le liste con `refs` si ha già l'elenco; per quelle per id (Voci, metodi, tipi) `refs` va aggiunto, **senza dare i nomi** (un viewer non vede le liste del registro: solo id e colore).
- ▸ **Voci:** sono una quarantina e i colori undici. Il colore di partenza si prende dal numero davanti («7.1», «7.2» → lo stesso), così a colpo d'occhio si vede la sezione. Le altre liste vanno per ordine.
- Le scelte dei campi di REGISTRY senza colore ne prendono uno di partenza allo stesso modo, ma **solo a schermo**: non si scrive nei dati.

### 6.2 Il colore si cambia dal menù
- In fondo a ogni menù con etichette, per l'admin, **«Edit colours»** (matita): il menù resta aperto e ogni voce mostra un pallino; cliccandolo si apre la palette (`core/Swatches`) sotto la voce; la scelta si salva subito e si vede ovunque. «Done» torna a scegliere.
- `core/SearchSelect` **non conosce le etichette**: riceve `palette?: string[]` e `onColor?: (value: string, color: string | null) => void`; senza, la matita non c'è. Lo stesso per `SearchSelectEditor` (griglia). Attenzione al fuoco: la lista si chiude al `blur` della casella, e le voci usano `onMouseDown` + `preventDefault`; matita, pallini e palette devono fare lo stesso, e la tastiera deve arrivarci (Tab nella lista, Esc chiude la palette e poi la lista).
- Un componente di `platform/` lo collega: `<LabelSelect kind="cash-method" …>` avvolge `SearchSelect` con scelte, palette e salvataggio (`platformApi.setLabel`, solo con `canManageSettings`). **Tutti i menù con etichette passano da lui**: così un menù nuovo è a posto da solo. `EditCell` e la griglia ricevono le stesse due proprietà.
- La chiave per salvare è `key` (id della voce), mentre il menù conosce il `ref` (nome della categoria, aliquota…): `labels.of(kind, ref).key`, che con 6.1 c'è per ogni voce.

### 6.3 I menù ancora di sistema
Un `<select>` non può avere colori. Al 1° dicembre ce n'erano circa 80. Si cambiano **quelli che scelgono un valore che ha un'etichetta** (Voce in `CategoryVoci.tsx`, categoria e tipo in `ItemTypesPanel.tsx`, posto in `BuildForm.tsx`, scelte in `FormBuilder.tsx` e `ViewTools.tsx`, e gli altri che si trovano cercando). ▸ **Non** si cambiano quelli tecnici (periodo, ordinamento, tipo di campo, ruolo, formato…): non sono dati, e colorarli sarebbe rumore. Una prova in `architecture.test.ts` elenca i file che possono ancora avere un `<select>`, così l'elenco può solo accorciarsi.

### 6.4 Prove e controllo della parte B
- **API:** colore di partenza stabile e uguale fra due letture; una voce nuova ne ha uno; `none` toglie il colore e `null` rimette quello di partenza; un viewer riceve id e colori ma **nessun nome** delle liste del registro; solo l'admin scrive; Ctrl+Z.
- **Sito:** `labelsOf` (manca una prova da prima), il colore di partenza delle Voci dal numero, `paletteColor` invariato.
- **Nel browser** (e qui si chiude anche «Da finire» di [etichette.md](etichette.md)): menù di una casella del registro, «New movement», TO PAY, griglia del budget (CATEGORY, PRIORITY, VAT %), CASH FROM, inventario, REGISTRY; matita da admin e assente da User e viewer; tastiera; tema chiaro e scuro; telefono; **Download di CASH REGISTER** con data, descrizione, Voce, metodo e importi nel file.
- **Velocità:** CASH REGISTER ha 815 righe e `MovementRow` è `memo`. Le scelte (`voci`, `methods`) devono restare lo stesso oggetto: misurare come in [prestazioni.md](prestazioni.md), §7, che aprire un pannello e cercare non siano più lenti.

---

## 7. Documenti da aggiornare nello stesso lavoro

[registro-di-cassa.md](registro-di-cassa.md) (conti, import, BANK, dati, API), [etichette.md](etichette.md) (colori di partenza, matita, `none`; togliere «Da finire»), [impostazioni.md](impostazioni.md) (Accounts, COLOUR, States, Priorities), [schema-database.md](schema-database.md) (`cash_account`, la migrazione; e `label`, `priority`, che mancano), [accesso-e-storico.md](accesso-e-storico.md) §8.5 (`cash_account`), [stile-interfaccia.md](stile-interfaccia.md) (la matita nei menù, l'etichetta), [collaudo.md](collaudo.md), [avvio.md](avvio.md) (conteggi), [prestazioni.md](prestazioni.md) (le righe della baseline la cui risposta cambia apposta: `treasury: register`; si rinnovano a mano solo quelle). Poi si toglie questo file da [README.md](README.md) e [todo.md](todo.md).

## 8. Comandi e avvertenze

```bash
docker compose exec -T web sh -c "cd /app/apps/web && npx tsc --noEmit -p . && npx vitest run"
```
```bash
docker compose exec -T api sh -c "cd /app/apps/api && npx tsc --noEmit -p . && npx vitest run"
```
```bash
docker compose exec -T api sh -c "cd /app/packages/calc && npx vitest run"
```
Prima di applicare una migrazione al database di sviluppo, una copia (`*.dump` è ignorato da git):
```bash
docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > copia-erp-prima-conti.dump
```
```bash
docker compose exec -T api sh -c "cd /app/apps/api && pnpm db:migrate && pnpm db:roles"
```
- I commit li fa solo l'utente. Nessun dato reale in documenti, prove o seed.
- Nel database di sviluppo ci sono dati veri: i salvataggi si provano intercettando `fetch` o con righe di prova tolte subito (anche dallo storico).
- I tipi di `tools/import-xlsx` non si possono controllare nel contenitore (errori «Cannot find module '@erp/api/…'» noti): `load-db.ts` e `reconcile.ts` non usano i conti, ma controllare con una ricerca di `CASH_ACCOUNTS` e `"paypal"`.
