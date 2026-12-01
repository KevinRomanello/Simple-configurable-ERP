# Istruzioni: gli anni del registro di cassa e la vista settembre–agosto

**Stato: da fare. Piano approvato dall'utente il 1° dicembre 2026.** Questo file è fatto per essere dato a un'altra chat: dice cosa fare, dove, in che ordine, cosa non toccare e come provare. Quando il lavoro è finito si toglie (insieme alla sua riga in [README.md](README.md) e in [todo.md](todo.md)) e quello che descrive resta nei documenti stabili (§9).

**Da leggere prima, in quest'ordine:** [CLAUDE.md](../CLAUDE.md) (le regole, che vincono su tutto), questo file, [registro-di-cassa.md](registro-di-cassa.md) (§4 «Com'è fatto», §5.1, §5.5 e §9 «Dove sta il codice»), [stagioni-anni-fiscali-e-macchine.md](stagioni-anni-fiscali-e-macchine.md).

## 1. Cosa ha chiesto l'utente

> «ho bisogno del piano per poter aggiungere un anno al registro di cassa e poi la possibilità di dividerlo per anno solare o per settembre-agosto»

Decisioni prese dall'utente il 1° dicembre 2026:

| Domanda | Decisione |
| --- | --- |
| In settembre–agosto si usa la stagione del sito (quella scelta nell'intestazione, come in TO PAY)? | **Sì.** Niente schede proprie del registro per le stagioni |
| FINANCIAL STATEMENT resta per anno solare? | **No: si sceglie anche lì**, anno solare o settembre–agosto («tanto sono dati calcolati») |

Il resto del piano è stato accettato com'era proposto, ed è quello scritto qui. Il via è dato: all'inizio basta dire in due righe da dove si parte. **Se qualcosa di questo piano si rivela sbagliato o va cambiato, ci si ferma e si chiede.**

## 2. Prima di cominciare: cosa c'è già nel working tree

Al 1° dicembre 2026 `HEAD` è `ff06738` e nel working tree ci sono **due lavori finiti o quasi, non ancora committati** (circa 120 file). Non annullarli e non mescolarli con questo:

1. **La velocità** (CASH REGISTER che ridisegna solo le righe cambiate, pagine caricate quando si aprono): finita e documentata in [prestazioni.md](prestazioni.md), §7.
2. **Le etichette colorate** ([etichette.md](etichette.md)): il codice c'è e le prove passano; **mancano** il giro nel browser e alcuni documenti (l'elenco è in fondo a quel file, «Da finire»). La migrazione `0046` è già applicata al database di sviluppo.

Tutte e due toccano `CashRegisterPage.tsx`. L'ordine consigliato all'utente: prima si chiudono le etichette, l'utente committa, poi si fa questo. Se nel working tree le etichette risultano ancora non committate, **chiedilo all'utente** prima di partire. Verifica sempre lo stato vero con `git status` e `git log`, questo file può essere vecchio.

Prove che passavano quando è stato scritto: API 648 (più 4 saltate), sito 323 (più 1 saltata), motore 279. I conteggi in [avvio.md](avvio.md) sono ancora quelli di prima delle etichette.

## 3. Regole da non dimenticare

- **I commit li fa solo l'utente.** Di git solo `status`, `diff`, `log`.
- Si parla all'utente **in italiano**; codice e commenti **in inglese**; documenti in italiano; testi del sito e nomi delle pagine in inglese, con i termini del foglio (Saldo al…, Progressivo, Entrate, Uscite, Cassa, Banca, Paypal).
- Soldi in **centesimi interi** nel codice e `numeric` nel database; date come **stringhe ISO**, mai `Date` locali nel calcolo.
- `packages/calc` è **puro**. `core/` del sito non conosce nessuno. Un modulo usa degli altri solo `public.ts`.
- **Mai dati reali** (nomi, importi, descrizioni) in documenti, prove o seed: solo dati inventati.
- **Semplice e pulito**: niente «chiusura» degli anni, niente schede di stagione nel registro, niente astrazioni per domani.
- Chi scrive in un modulo usa `useDraft`: la prova `architecture.test.ts` del sito non passa con un `FormPanel` che non tiene la bozza.
- Chi scrive una riga memoizzata passa oggetti e funzioni **stabili** (`useMemo`, `useCallback`): `MovementRow` è `memo` e un oggetto nuovo a ogni disegno le rifà disegnare tutte e 815.

## 4. Com'è oggi (verificato nel codice il 1° dicembre 2026)

### Il calcolo, `packages/calc/src/register.ts`
- `registerTimeline(entries, openings)`: una catena sola. Mette in ordine i movimenti (giorno, poi id), li scorre **anno solare per anno solare** e tiene i saldi correnti; all'inizio di un anno applica i saldi scritti (`Opening { year, account, cents }`) solo ai conti che ne hanno uno, gli altri **riportano**. Dà `rows` (ogni movimento con i saldi dopo di lui) e `years: Map<number, { opening, closing }>` per gli anni che hanno un movimento o un saldo scritto.
- `balancesAt(entries, openings, date)`: il saldo a fine giornata, **`null`** se non c'è nessun saldo scritto fino a quell'anno (il BANK scritto a mano resta). Lo usa il BANK di CASH FLOW. **Non si tocca.**
- `totalOf` = Cassa + Banca (Paypal a parte).

### Il server, `apps/api/src/modules/treasury/`
- `cash.service.ts`: `loadRegister` (tutti i movimenti e tutti i saldi scritti), `yearBalances` (un anno senza dati riparte dalla chiusura dell'ultimo prima), `getRegister(year?)` (default: l'anno di oggi), `setOpening`. Permesso di tutto: `assertCanManageCash` (admin, o pm con la spunta Treasury).
- `getRegister` filtra le righe con `r.entry.on.startsWith(String(shown))` e dà `years` = l'anno di oggi più gli anni della timeline, dal più recente. **Per questo un anno vuoto non si può aprire.**
- `statement.service.ts`: `getStatement(year?)`, stesso filtro per anno, righe da `financialStatement(entries, layout)` (puro, non sa niente di anni), `years` dai soli movimenti.
- `cash.routes.ts`: `GET /register`, `GET /statement` (tutti e due con `registerQuery = { year? }` di `cash.schema.ts`), `PUT /openings`, l'import.
- `cash-import.service.ts`: l'import dell'Excel, **per anno solare** (il foglio è così). **Non si tocca.**
- `treasury.undo.ts` (Ctrl+Z: tabelle `cash_entry`, `cash_opening`, `cash_category`, `cash_method`), `treasury.contract.ts` (nomi per lo storico, permessi, etichette).
- Tabelle in `db/schema/treasury.ts`: `cash_entry` (`entryOn`, `amount` con segno…), `cash_opening` (`year`, `account`, `amount`, unico per anno e conto: è il saldo al **1° gennaio**).

### La stagione
- È **una per tutto il sito** (regola del progetto). Nel server arriva dall'header `X-Season` e si chiede con `getCurrentSeason()` (`platform/seasons/seasons.service.ts`): ha `name` («2026-2027»), `startsOn`, `endsOn`.
- Nel sito: `SeasonSwitcher` (`platform/SeasonSwitcher.tsx`) è il selettore dell'intestazione; la `Shell` lo mette in `PageScope` per le pagine `season: "chosen"`, e `PageHeader` lo disegna accanto al titolo. Scegliere una stagione fa `resetQueries` e **rimonta la pagina** (la chiave del `Suspense` nella `Shell` è stagione + indirizzo): lo stato della pagina si perde, ciò che sta nel browser no.
- Nel manifesto (`modules/treasury/index.tsx`) `/register` è `season: "used"` e `/statement` non ha `season`. `manifests.test.ts` lo controlla. **Restano così.**

### Il sito, `apps/web/src/modules/treasury/`
- `CashRegisterPage.tsx`: schede degli anni con `Tabs`, `year` in `useState`, query `["cash-register", year ?? "now"]`; `OpeningRow` = la riga «Saldo al 01/01/…» con una `CommitInput` per conto; `MovementForm` (nuovo movimento e matita) con bozza `cash-movement:new`, che parte da `todayIso()`; filtri (conto, mese, Voce, testo, «Invoice not checked»).
- `MovementRow.tsx`: la riga, `memo`. `accounts.ts`: i conti e i loro nomi. `StatementPage.tsx`: schede degli anni, e le righe `title` scrivono l'anno.
- `HomeBalances.tsx` (HOME): usa la stessa query `["cash-register", "now"]`, cioè **l'anno solare di oggi**. Deve restare così: la chiave `"now"` non va usata per altro.
- Un movimento con la data di un altro anno, appena salvato, **sparisce dalla vista senza avvisi**.

### Due cose che cambiano da sole caricando un anno passato
I movimenti da settembre a dicembre 2025 cadono nella **stagione 2025-2026**, che è già nel sito: entrano nelle entrate sponsor ACTUAL di CASH FLOW (con la loro IVA), in ADMINISTRATION e fra i pagamenti da collegare di TO PAY. È corretto (tutto va per data) ma i numeri di quella stagione cambiano: **l'utente lo sa**. Va scritto nell'ⓘ di «New year» e nei documenti, non impedito. Anche il BANK delle stagioni finite può passare da «scritto a mano» a «dal registro», se si scrive il saldo al 1° gennaio di quell'anno.

## 5. Cosa si fa

```
CASH REGISTER ⓘ                 [Calendar year|Sep–Aug] [New year] [Import from Excel] [Download] [New movement]
2027  2026  2025

CASH REGISTER ⓘ  Season 2026-2027 ▾   [Calendar year|Sep–Aug]      [Import from Excel] [Download] [New movement]
```

### 5.1 Aggiungere un anno
- **«New year»** (pulsante `ghost` nelle `actions`, solo in Calendar year): apre sotto l'intestazione un modulo con **Year** (di base l'anno dopo il più recente dell'elenco) e, per ogni conto, il saldo al 1° gennaio **facoltativo**: vuoto vuol dire «riparte da dove finisce l'anno prima».
- L'anno si salva in una tabella sua (`cash_year`): resta anche da vuoto, è per tutti, è nello storico e si annulla con Ctrl+Z. Salvato, la pagina passa a quell'anno.
- Si può **togliere** solo se è vuoto (nessun movimento, nessun saldo scritto): il comando sta nella riga «No movements in this year yet» di quell'anno. L'anno di oggi c'è sempre e non si aggiunge né si toglie.
- **«New movement»** parte da oggi se oggi è nel periodo mostrato; se il periodo è passato, dal suo ultimo giorno; se è futuro, dal primo.
- **Un movimento fuori dal periodo** (nuovo, o con la data cambiata nella casella o con la matita) dà un avviso: «Saved on 12/03/25: it is not in the period shown (2026)».
- **Il controllo fra anni:** se un anno ha un saldo scritto e c'è un anno prima con dati, e i due non coincidono, la riga del saldo lo dice, conto per conto: «2025 ends with … : 12,00 € of difference». È un avviso, non blocca niente. Svuotare la casella fa riportare il saldo (c'è già).

### 5.2 Dividere il registro: anno solare o settembre–agosto
- È **solo un'altra finestra** sulla stessa catena: i progressivi di ogni riga **non cambiano**.
- **Calendar year** (di base): com'è oggi.
- **Sep–Aug**: il periodo è la stagione del sito, scelta con `SeasonSwitcher` accanto al titolo. Niente schede degli anni e niente «New year» (le stagioni si creano in Settings; l'ⓘ della pagina lo dice).
- La prima riga è **«Saldo al 01/09/2026»**, calcolata, **non modificabile** (i saldi si scrivono solo al 1° gennaio).
- Se dentro il periodo c'è un **saldo scritto al 1° gennaio**, la sua riga compare al suo posto fra i movimenti, modificabile come sempre; senza, il progressivo farebbe un salto inspiegabile. Se nessun conto ha un saldo scritto, la riga non c'è (i saldi riportano). Con un ordine scelto dall'utente (colonna ordinata) le righe dei saldi stanno in cima, come oggi il saldo iniziale.
- Il filtro **Month** segue il periodo (Sep…Aug). Le schede dei saldi sono quelle alla **fine del periodo**. Il titolo del Download è «Cash register 2026-2027».
- La scelta resta **nel browser di ognuno** (`useBrowserChoice`).

### 5.3 FINANCIAL STATEMENT
- Stessa scelta, **separata** da quella del registro (il rendiconto legale può restare per anno solare mentre il registro si guarda per stagione). In Sep–Aug il `SeasonSwitcher` sta accanto al titolo e le righe `title` scrivono «2026-2027».
- Le righe, l'ordine e le somme **non cambiano**. L'ⓘ della pagina dice che il foglio della tesoreria è per anno solare, quindi solo quella vista si confronta con lui.

### 5.4 Cosa resta fuori
L'import dell'Excel per stagione; la chiusura o il blocco di un anno; i saldi scritti a una data diversa dal 1° gennaio; schede di stagione per anni senza una stagione creata; il pannello «Pagamenti e Scadenze».

## 6. Come si fa, passo per passo

Ogni passo si chiude con le sue prove verdi prima di passare al seguente.

### Passo 1: il calcolo (`packages/calc/src/register.ts`)

1. `YearBalances` prende un campo in più, ciò che l'anno avrebbe avuto riportando:
   ```ts
   export interface YearBalances {
     /** What the year before ended with, before the openings typed for this one; null when there is nothing before. */
     carried: Balances | null;
     opening: Balances;
     closing: Balances;
   }
   ```
   In `registerTimeline` si mette `carried: first ? null : { ...running }` **prima** di applicare i saldi. Attenzione: `yearBalances` in `cash.service.ts` costruisce un `YearBalances` a mano per gli anni senza dati.
2. Una funzione nuova, pura:
   ```ts
   /** The balances at the start of a day: the openings of 1 January count on that day. */
   export function balancesAtStart(timeline: Timeline, day: string): Balances
   /** The balances at the end of a day. */
   export function balancesAtEnd(timeline: Timeline, day: string): Balances
   /** A stretch of the register: what it starts and ends with, and its movements, whose balances are the ones of the whole register. */
   export function registerWindow(timeline: Timeline, from: string, to: string): { opening: Balances; closing: Balances; rows: RegisterRow[] }
   ```
   Regole (senza calcoli con le date, solo confronti fra stringhe ISO):
   - `balancesAtEnd(day)`: l'ultima riga **dello stesso anno** con `on <= day`; se non c'è, `years.get(anno).opening`; se l'anno non è nella timeline, la `closing` dell'ultimo anno prima; se non c'è niente prima, zero.
   - `balancesAtStart(day)`: se `day` è un 1° gennaio, `years.get(anno)?.opening`, altrimenti la chiusura dell'ultimo anno prima, altrimenti zero; se non lo è, come `balancesAtEnd` ma con le righe `on < day`.
   - `registerWindow`: `opening = balancesAtStart(from)`, `closing = balancesAtEnd(to)`, `rows` con `from <= on <= to`.
3. Prove in `register.test.ts` (dati inventati):
   - la finestra dell'anno solare dà gli stessi `opening`, `closing` e righe di prima (confrontare con `years`);
   - settembre–agosto senza saldi scritti in mezzo: l'apertura al 01/09 è il saldo del 31/08; i progressivi delle righe sono **gli stessi** nelle due finestre;
   - con un saldo scritto al 1° gennaio diverso dal riporto: la chiusura della stagione parte da quello;
   - stagione che comincia in un anno senza dati (2025 vuoto, 2026 con saldo scritto): apertura zero, e il saldo del 1° gennaio conta;
   - saldo scritto in un anno senza movimenti, dentro la finestra: la chiusura lo vede;
   - `carried` è `null` per il primo anno e vale la chiusura di prima per gli altri, anche saltando un anno.
   - **Mutazioni** da provare a mano (devono far cadere almeno una prova): `<` al posto di `<=` in `balancesAtEnd`; ignorare il saldo del 1° gennaio in `balancesAtStart`.

### Passo 2: il server

**Tabella** in `db/schema/treasury.ts`:
```ts
/** A year of the register added by hand, so that it can be opened before it has anything; a year with a movement or an opening is there anyway. */
export const cashYear = pgTable("cash_year", { id: id(), year: integer().notNull().unique() }, (t) => [check("cash_year_range", sql`${t.year} between 2000 and 2100`)]);
```
Migrazione **`0047`** (controlla che `0046` sia l'ultima):
```bash
docker compose exec -T api sh -c "cd /app/apps/api && npx drizzle-kit generate --name cash_years"
```
Poi si aggiunge a mano in fondo al file SQL il trigger dello storico, con `--> statement-breakpoint` prima:
```sql
CREATE TRIGGER audit_cash_year AFTER INSERT OR UPDATE OR DELETE ON "cash_year" FOR EACH ROW EXECUTE FUNCTION audit_row();
```
(Nessuna chiave esterna, quindi niente `DEFERRABLE`.)

**Da aggiornare per la tabella nuova:** `treasury.undo.ts` (`tables`), `treasury.contract.ts` (`auditLabels`: `cash_year: (row) => \`year ${String(row.year ?? "")}\``), `test/helpers.ts` (`resetData`: aggiungerla alla `truncate` di `cash_entry, cash_opening…`). `changes.routes.test.ts` controlla che ogni tabella con lo storico sia nella regola di un proprietario.

**Periodo**, in un file nuovo `modules/treasury/period.ts`:
```ts
export interface Period { by: "year" | "season"; name: string; from: string; to: string }
/** The period asked for: a calendar year (default: this one), or the season chosen in the site. */
export async function periodOf(query: { by?: "year" | "season"; year?: number }): Promise<Period>
```
Per l'anno: `name` = «2026», `from` = `2026-01-01`, `to` = `2026-12-31`. Per la stagione: `getCurrentSeason()`, `name`, `startsOn`, `endsOn`.

**`cash.schema.ts`**: `registerQuery` prende `by: z.enum(["year", "season"]).default("year")`; `year` insieme a `by=season` è un **400**. Nuovi: `yearInput` (`year` 2000–2100 intero, `openings` facoltativo: per conto un importo nella forma di `openingInput`), `yearParam`.

**`getRegister`** usa `periodOf` e `registerWindow`. La risposta diventa:
```ts
{
  period: Period,
  /** The calendar years there are: today's, the ones with a movement or an opening, the ones added; newest first. */
  years: number[],
  /** The rows of the balances, in the order they go among the movements: the start of the period, and every 1 January inside it that has a typed opening. */
  openings: {
    on: string,                                   // "2026-01-01", or "2026-09-01"
    balances: Balances, total: number,
    /** Which accounts have an opening typed on that day; null when it cannot be typed (the start of a season). */
    typed: Record<CashAccount, boolean> | null,
    /** For the typed accounts, how much they differ from where the year before ended; null when there is no difference or nothing before. */
    gap: Partial<Balances> | null,
  }[],
  closing: Balances, total: { opening: number, closing: number },
  /** Whether the year shown was added by hand and has nothing in it: it can be taken away. */
  removable: boolean,
  entries: [...]                                  // as today
}
```
`year`, `opening` e `openingSet` spariscono (li sostituiscono `period` e `openings`). Nel modo «anno», `openings` ha sempre **una** riga, al 01/01, anche senza saldi scritti (`typed` tutto falso).

**`years`** in una funzione sola (`registerYears`), usata anche dal rendiconto.

**`getStatement`** usa `periodOf`, filtra con `from <= on <= to` e risponde `{ period, years, rows }`.

**Anni**: `addYear({ year, openings })` (409 «2026 is already in the register» se è in `years`; in una transazione sola inserisce l'anno e i saldi scritti), `removeYear(year)` (404 se non è in `cash_year`; 409 «2025 has 3 movements: it cannot be taken away» o «2025 has an opening balance…»). Tutti e due con `assertCanManageCash` e `runWrite`. Rotte: `POST /years` (201), `DELETE /years/:year` (204).

**Prove** (`cash.routes.test.ts`, `statement.routes.test.ts`; più quelle che leggono la forma vecchia della risposta, da adattare):
- permessi: admin e tesoreria sì; pm senza spunta, pm con la sola spunta Sponsors e viewer 403, sulle due rotte nuove;
- un anno aggiunto compare in `years` del registro e del rendiconto, anche senza dati; aggiungerlo di nuovo, aggiungere l'anno di oggi o uno con dati dà 409; con i saldi li scrive; anni fuori da 2000–2100 o non interi 400;
- si toglie da vuoto; con un movimento o un saldo 409; uno che non c'è 404;
- un anno vuoto aggiunto riporta la chiusura di prima;
- `by=season`: solo i movimenti della stagione (con `X-Season` di un'altra stagione, quella), i progressivi uguali a quelli dell'anno solare, la riga al 01/09 con `typed: null`, quella al 01/01 solo se c'è un saldo scritto; `by=season&year=2026` dà 400;
- `gap`: presente quando il saldo scritto non coincide, solo per i conti che differiscono; assente senza anni prima o quando coincide;
- il rendiconto per stagione somma solo i movimenti fra settembre e agosto;
- Ctrl+Z: aggiunto un anno, annullato sparisce; tolto, annullato torna (le due in `changes.routes.test.ts` o qui);
- `combinations.routes.test.ts` e `routes.test.ts` restano verdi (le rotte stanno sotto `/api/treasury`).

### Passo 3: il sito

- `types.ts`: `Period`, `CashRegister` e `Statement` come sopra. `api.ts`: `cashRegister({ by, year })`, `cashStatement({ by, year })`, `addCashYear`, `removeCashYear`.
- **Attenzione a `HomeBalances`**: `cashRegister()` senza argomenti resta l'anno solare di oggi, con chiave `["cash-register", "now"]`. In Sep–Aug la chiave è `["cash-register", "season"]`, per un anno `["cash-register", year]`.
- Un pezzo piccolo condiviso dalle due pagine, `modules/treasury/PeriodChoice.tsx`: le `Chips` «Calendar year | Sep–Aug» (`label="Period"`), e un hook `usePeriodChoice(key)` sopra `useBrowserChoice(key, ["year", "season"])`. Chiavi: `erp.register-period` e `erp.statement-period`.
- **Il selettore della stagione**: solo in Sep–Aug la pagina avvolge il suo `PageHeader` con `<PageScope.Provider value={<SeasonSwitcher />}>` (`PageScope` da `core/ui`, `SeasonSwitcher` da `platform/SeasonSwitcher`). Non si cambia il manifesto. Cambiare stagione rimonta la pagina: il modo resta perché è nel browser.
- **`CashRegisterPage`**: `by` da `usePeriodChoice`, `tabs` solo in modo «anno»; titoli e testi da `data.period.name`; mesi nell'ordine del periodo (costruirli da `period.from`, non da due liste); data di partenza di «New movement» dal periodo; avviso con `useNotify("info", …)` quando una data salvata cade fuori da `period.from…period.to` (per la casella della data nel `update` della pagina: il callback deve restare stabile, quindi dipende solo da `act`, `notify`, `from`, `to`). Le righe dei saldi: `OpeningRow` riceve una voce di `openings`; `typed === null` si disegna senza caselle; `gap` come `hint warning` sotto l'etichetta. Le righe del 1° gennaio si intercalano per data **solo senza ordinamento scelto**.
- **Modulo «New year»** (`modules/treasury/NewYear.tsx`): `FormPanel` + `useDraft("cash-year:new", …)` + `DraftNote`; si apre con `useAdder("cash-year:new")` come l'editor di `modules/inventory/ItemPage.tsx` (`toggle`, `adding`, `hide`, `report` con `DraftGuardContext.Provider`). Un saldo vuoto non si manda. Dopo il salvataggio: `discard`, chiude, passa all'anno nuovo.
- **«Remove this year»**: nella riga vuota, solo con `data.removable`; `window.confirm`, poi torna all'anno di oggi.
- **`StatementPage`**: stesse `Chips` e `PageScope`; le righe `title` scrivono `period.name` («importi parziali 2026-2027»).
- Le spiegazioni vanno negli **ⓘ** (`description` di `PageHeader`, `help` dei pannelli), non come testo in vista: è una scelta dell'utente.
- Aiuti visivi: seguire [stile-interfaccia.md](stile-interfaccia.md); niente colori o componenti nuovi. La riga del saldo in mezzo usa la classe `opening` che c'è già.
- Prove del sito: una prova pura per l'ordine dei mesi di un periodo e una per la data di partenza di «New movement» (mettere le due funzioni in un file `period.ts` del modulo, senza React); `manifests.test.ts` e `architecture.test.ts` devono restare verdi **senza** modifiche.

### Passo 4: database di sviluppo, giro nel browser, documenti

1. Copia e migrazione del database di sviluppo:
   ```bash
   docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > copia-erp-prima-anni-registro.dump
   ```
   ```bash
   docker compose exec -T api sh -c "cd /app/apps/api && pnpm db:migrate && pnpm db:roles"
   ```
   (`*.dump` è ignorato da git. `db:roles` serve: dà all'utente dell'API i permessi sulla tabella nuova.)
2. Il giro nel browser (§8).
3. I documenti (§9).

## 7. Comandi

Dalla radice del repository, con i contenitori accesi (`docker compose up -d`):

```bash
docker compose exec -T web sh -c "cd /app/apps/web && npx tsc --noEmit -p . && npx vitest run"
```
```bash
docker compose exec -T api sh -c "cd /app/apps/api && npx tsc --noEmit -p . && npx vitest run"
```
```bash
docker compose exec -T api sh -c "cd /app/packages/calc && npx vitest run"
```

- La suite dell'API dura circa 2 minuti e gira su `erp_test`, ricreato da zero: prova anche la migrazione.
- I tipi dello strumento d'import (`tools/import-xlsx`) **non si possono controllare nel contenitore** (il `package.json` viene dall'immagine): gli errori «Cannot find module '@erp/api/…'» sono noti. Il suo `statement.test.ts` usa `financialStatement`, che non cambia.
- **Benchmark** (`BENCH=1 npx vitest run test/perf` nella cartella dell'API, [prestazioni.md](prestazioni.md)): le righe `treasury: register` e `treasury: financial statement` daranno «DIFFERENT ANSWER» perché la forma della risposta cambia apposta. Si rinnovano **solo quelle due righe** di `baseline.json`, a mano; `BENCH_SAVE=1` le riscriverebbe tutte.
- `zsh`: i glob vanno fra virgolette (`--include='*.ts'`). Il filesystem del Mac non distingue le maiuscole: non creare due file che differiscono solo per quelle (nel modulo del sito ci saranno `period.ts` e `PeriodChoice.tsx`: nomi diversi, va bene).
- Il browser integrato su `http://localhost:5173`: se la sessione è scaduta, «Sign in as developer» (locale, senza password).
- **Non scrivere nei dati veri** per provare: nel database di sviluppo ci sono movimenti reali e righe di prova dell'utente. Per i salvataggi, intercettare `fetch` nella pagina e rispondere con una risposta finta, oppure creare un anno lontano (es. 2090), provarci e toglierlo con le sue sole righe di storico.

## 8. Come si capisce che è finito

**Nel registro**
- [ ] «New year» con 2027 (futuro): la scheda resta dopo un ricaricamento, il saldo al 01/01/2027 è in grigio e uguale alla chiusura del 2026; toglierlo lo fa sparire; Ctrl+Z lo riporta.
- [ ] «New year» con un anno passato e saldi scritti: si vedono; in un anno dopo con saldi diversi compare l'avviso della differenza, con gli importi giusti.
- [ ] Aggiungere due volte lo stesso anno o l'anno di oggi: messaggio chiaro, niente doppioni.
- [ ] Sep–Aug sulla stagione di oggi: prima riga «Saldo al 01/09/…» non modificabile e uguale al progressivo del 31/08; i progressivi di una riga scelta a caso sono **identici** nelle due viste; il saldo scritto al 01/01, se c'è, sta fra i movimenti di dicembre e gennaio.
- [ ] Sep–Aug sulla stagione passata, cambiando stagione dall'intestazione: la pagina resta in Sep–Aug.
- [ ] I mesi del filtro sono Sep…Aug; le schede dei saldi, il titolo e il Download seguono il periodo. **Scaricare davvero l'Excel** e controllare che ci siano data, descrizione, Voce, metodo e importi (il difetto dei pulsanti tolti è stato corretto con le etichette e non è ancora riprovato).
- [ ] Nuovo movimento con la data di un altro anno, e data cambiata in una casella: avviso.
- [ ] «Link to budget lines» in Sep–Aug apre le righe della stagione mostrata.
- [ ] Ricaricando la pagina la scelta del periodo è ricordata; in un altro browser no.
- [ ] La pagina resta veloce: aprire un pannello e scrivere nella ricerca non sono più lenti di [prestazioni.md](prestazioni.md), §7.

**Nel rendiconto**
- [ ] Anno solare: le stesse cifre di prima (confrontare a occhio un paio di righe prima e dopo).
- [ ] Sep–Aug: titoli «2026-2027», cifre solo della stagione; la scelta è indipendente da quella del registro.

**Altrove**
- [ ] HOME «The team's money» è come prima, anche con il registro in Sep–Aug.
- [ ] CASH FLOW (BANK), TO PAY, ADMINISTRATION invariati se non si è caricato niente.
- [ ] Un pm senza la spunta Treasury non vede niente di nuovo e le rotte gli rispondono 403.
- [ ] Budget spento (Settings › App › Modules) e tesoreria accesa: il registro e le due viste funzionano.
- [ ] Tema chiaro e scuro, e telefono.
- [ ] Nessun errore in console; tipi e suite verdi.

## 9. Documenti da aggiornare nello stesso lavoro

| Documento | Cosa |
| --- | --- |
| [registro-di-cassa.md](registro-di-cassa.md) | la pagina (anni aggiunti, le due viste, la riga del saldo in mezzo, l'avviso della differenza, i movimenti fuori periodo), i dati (`cash_year`), l'API (`/register` e `/statement` con `by`, `/years`), FINANCIAL STATEMENT con la scelta, le prove, «Dove sta il codice»; e che cosa cambia nelle stagioni caricando un anno passato |
| [stagioni-anni-fiscali-e-macchine.md](stagioni-anni-fiscali-e-macchine.md) | il registro e il rendiconto si possono guardare per stagione |
| [schema-database.md](schema-database.md) | la tabella `cash_year` e la migrazione `0047` |
| [accesso-e-storico.md](accesso-e-storico.md) | `cash_year` nella riga «tesoreria» della tabella di ciò che Ctrl+Z rimette (§8.5) |
| [stile-interfaccia.md](stile-interfaccia.md) | la bozza `cash-year:new` nella tabella delle bozze (punto 33) |
| [prestazioni.md](prestazioni.md) | le due righe della baseline rinnovate e perché |
| [collaudo.md](collaudo.md) | una voce con la data: cosa è cambiato, prove (conteggi veri), nel browser (solo ciò che è stato davvero fatto), visto provando, **non provato** |
| [avvio.md](avvio.md) | i conteggi delle prove |
| [da-decidere.md](da-decidere.md) | se parla degli anni del registro (D7: le righe del 2025 del foglio), dire che ora il 2025 si può aprire |
| [README.md](README.md), [todo.md](todo.md) | togliere la riga di questo file, quando è finito |
| [hardcoded-registry.md](hardcoded-registry.md) | solo se si scrive nel codice un valore da rendere impostabile (non dovrebbe servire: settembre–agosto viene dalle stagioni, `seasonDates`) |

Nei documenti si scrive **solo ciò che è stato fatto e misurato**; ciò che non si è provato si dice.
