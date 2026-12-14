# REGISTRY come interfaccia di tutto il database: le tabelle fisse

**Stato: la prima parte della tappa 1 è fatta (1° dicembre 2026): Movements e Budget lines si vedono in REGISTRY, dal 14 dicembre anche Items dell'inventario (§1bis); restano le altre tabelle della tappa 1 e le tappe 2 e 3.** La prima metà (§1–§5) è il design e resta; la seconda (§6–§10) sono le istruzioni per la chat che lo fa, e si toglie a lavoro finito. Ogni tappa serve da sola, e dopo ognuna ci si può fermare.

**Da leggere prima:** [CLAUDE.md](../CLAUDE.md), questo file, [anagrafiche.md](anagrafiche.md) (§2–§7, §10, §12), [anagrafiche-architettura.md](anagrafiche-architettura.md) (ADR-1), [moduli-architettura.md](moduli-architettura.md) (§4, §5, §7, §8).

---

# Il design

## 1. Cosa chiede l'utente, e cosa si è deciso

Ogni volta che la tesoreria cambia il suo foglio (una colonna, un riepilogo, una riga del rendiconto) serve mettere mano al codice. L'utente vuole che **REGISTRY sia l'interfaccia del database**: da lì si vede ogni tabella, anche quelle dei moduli, e si aggiungono colonne; le pagine dei moduli restano interfacce fatte da noi, fisse, per gestire quei dati (al posto dei Google Form).

| Decisione | Scelta |
| --- | --- |
| Dove vivono i dati | **dove sono oggi.** REGISTRY resta il database delle tabelle del team e **in più mostra** le tabelle dei moduli («tabelle fisse»). Niente da spostare, niente copie: un dato sta in un posto solo |
| Regola unica | ogni tabella in REGISTRY ha **colonne di base** (di un modulo, bloccate) e **colonne aggiunte** (libere). Una tabella del team è il caso in cui nessun modulo ha colonne di base |
| Colonne di base | si rinominano in REGISTRY, si spostano e si nascondono nelle viste; **non si tolgono e non cambiano tipo**: i calcoli ci si appoggiano |
| Pagine dei moduli | restano fisse, e mostrano anche le colonne aggiunte. Nessun costruttore di interfacce |
| Chi aggiunge le colonne | gli admin dappertutto; la tesoreria (`canManageCash`) sulle sue tabelle |
| Le colonne aggiunte nei totali | **no**: TOTAL, CASH FLOW, BANK e rendiconto usano solo le colonne di base. In REGISTRY si sommano e si usano nelle formule |
| REGISTRY spento | le colonne aggiunte **restano nelle pagine** dei moduli (si leggono e si scrivono); sparisce solo l'interfaccia di REGISTRY |
| Come si calcola | resta codice |

**Scartato:** spostare budget, tesoreria e inventario nella scatola di REGISTRY (`reg_record.data`, JSON). Si perderebbero gli importi esatti (i numeri di REGISTRY sono `number` di JavaScript), i collegamenti con un importo (`cash_entry_line.amount`), i permessi per area e stagione, e i vincoli del database; le colonne di base sarebbero bloccate lo stesso. **Scartato** anche leggere direttamente le tabelle di Postgres: una riga del budget è in tre tabelle, le colonne calcolate (Progressivo, OUTFLOW) nel database non ci sono, e si salterebbero i controlli.

## 1bis. Cosa c'è adesso (tappa 1, prima parte)

- In **REGISTRY**, sotto le tabelle del team, le sezioni **Budget** (Budget lines), **Inventory** (Items) e **Treasury** (Movements), con il lucchetto. Non sono nel menù laterale. Si filtrano, si ordinano, si raggruppano, si sommano, si scaricano e si salvano viste (griglia, kanban, calendario, linea del tempo, galleria), come ogni tabella.
- **Gli stessi numeri delle pagine**: le righe vengono dalle stesse funzioni (`allMovements` del registro, `computedSeason` del budget, `listItems` dell'inventario). Movements sono i movimenti di **tutti gli anni**, Budget lines le righe di **tutte le stagioni** (non quelle dell'area derivata ADMINISTRATION). Items sono **tutti gli articoli**, con tutto ciò che INVENTORY non mostra più nell'elenco (codice, comprati, prezzo, valore, posti, pericolosità, testi); il prezzo è sempre il netto dell'ultimo acquisto. I **parametri dei tipi** non sono colonne: sarebbero decine, quasi sempre vuote (ci sono filtrando INVENTORY per un tipo).
- **Chi vede cosa**: Movements chi ha `canManageCash`, Budget lines e Items chiunque entri. Non contano le regole di accesso né l'essere admin. Con il modulo spento la tabella non c'è (404) e le sue righe non si chiedono.
- **Chi la gestisce** (`canManage`: la tesoreria per Movements, gli admin per Budget lines e Items) può cambiare il **nome** della tabella, l'icona, la descrizione, il **nome, la descrizione e l'ordine delle colonne**, e le **viste**. **Tutto il resto è rifiutato** (400 «… is a table of the site: its records are changed in its page»): scrivere, importare, duplicare o cancellare record, commenti, campi nuovi o tolti, accessi, moduli, viste pubbliche, webhook, e i **collegamenti** verso una tabella fissa.
- I menù a scelta hanno le voci della loro lista con i **colori delle etichette** ([etichette.md](etichette.md)); gli altri (Season, Area, Project, fondi, fornitori) quello che c'è nelle righe.

**Come è fatto, e dove è più piccolo del design:**
- la dichiarazione è `fixedTables` in `platform.public.ts`; le schede sono `treasury.fixed.ts`, `budget.fixed.ts` e `inventory.fixed.ts`, lette dai contratti;
- nel database (migrazione `0050`) ci sono `reg_table.fixed_key` e `reg_field.base_key`; `reg_record.row_id` arriva con la tappa 2, che ne ha bisogno. Le righe di `reg_table` e `reg_field` le scrive `ensureFixedTables()` all'avvio (`main.ts`): aggiunge ciò che manca e non tocca i nomi dati dalle persone;
- `modules/registry/fixed.service.ts` fa tutto il resto: `activeFixedTables`, `fixedLevels` (che cosa può fare chi guarda), `fixedContent` (i record). I valori stanno in `data` come quelli di ogni record: **non si possono salvare**, perché ogni scrittura passa da `lockTable` o da `managed`, che rifiutano una tabella fissa. Il `base` separato del §3 servirà quando ci saranno le colonne aggiunte;
- nel motore: `Table.fixed`, `RecordRow.rowId`, `Viewer.fixed` e la regola in `access.ts`. `reaches()` non serve finché niente si collega a una tabella fissa;
- l'id di un record nel motore è negativo e segue l'ordine del proprietario; fuori è sempre quello della sua tabella (`rowId`).

Le misure: sul registro vero 842 movimenti in 23–44 ms e 54 righe in 24–36 ms (in sviluppo, rete compresa); alla taglia di prova in [prestazioni.md](prestazioni.md).

## 2. La scheda di una tabella fissa

Ogni proprietario (modulo, ponte, nucleo) **dichiara** le sue tabelle nel suo contratto; REGISTRY legge le dichiarazioni di chi è acceso e non conosce nessun modulo. In `platform/platform.public.ts`:

```ts
/** A column of a fixed table, in the words of the core: the registry turns it into one of its fields. */
export interface FixedColumn {
  /** Names it for good (the views hold it): never changed, never reused. */
  key: string;
  name: string;
  kind: "text" | "longtext" | "number" | "money" | "date" | "checkbox" | "choice" | "url";
  /** choice: its values, for the filters; the rows may have others. `label` is the kind of its labels (docs/etichette.md). */
  choices?: string[];
  label?: string;
  /** number: how many decimals. */
  precision?: number;
  /** Worked out, not kept: said in the interface. */
  computed?: boolean;
  description?: string;
}

/** A row: its id in the owner's table, and its values by column key. Money in cents, dates as YYYY-MM-DD, null for nothing. */
export interface FixedRow { id: number; values: Record<string, unknown> }

export interface FixedTable {
  /** "cash-entry": names it for good. */
  key: string;
  /** Where the registry lists it ("Treasury"). */
  section: string;
  name: string;
  icon?: string;
  description?: string;
  columns: FixedColumn[];
  /** The column that names a row. */
  title: string;
  /** The page of the site it is managed in ("/register"), for a link back. */
  page?: string;
  /** Every row, whoever asks (who may see them is `canRead`): the registry filters by itself. */
  rows: (db: Db) => Promise<FixedRow[]>;
  canRead: (user: User) => boolean;
  /** Who adds columns and views. */
  canManage: (user: User) => boolean;
  /** Of these rows, the ones the person may change today (area, season open): the values of the added columns follow it. */
  editable: (db: Db, user: User, rowIds: number[]) => Promise<Set<number>>;
}
export const fixedTables = defineDeclaration<FixedTable>("fixedTables");
```

**Attenzione alla regola di architettura:** solo REGISTRY e `registry-access` usano `@erp/registry`, e la prova rifiuta nel nucleo e negli altri moduli **qualsiasi import che contenga «registry»**. Per questo i tipi qui sopra non vengono dal motore e nessun file del nucleo deve avere «registry» nel nome. Il nuovo nome va nell'elenco dei nomi pubblici di `architecture.test.ts`.

### Le tabelle

| Proprietario | Tabella (chiave) | Colonne di base |
| --- | --- | --- |
| tesoreria | Movements (`cash-entry`) | Data, **Descrizione**, Voce, Metodo, Conto, Importo (con segno), Check fattura, Sponsorship, Progressivo del conto *(calc.)*, Progressivo cumulato *(calc.)*, Inflow ricevuto *(calc.)*, Righe pagate *(calc.)* |
| tesoreria | Voci (`voce`), Payment methods (`cash-method`), Accounts (`cash-account`, la lista dei conti c'è: [registro-di-cassa.md](registro-di-cassa.md), §4 «I conti») | nome e quel che hanno, usato da *(calc.)* |
| tesoreria | Statement rows (`statement-row`, §7) | etichetta, tipo, Voce, cosa somma |
| budget | Budget lines (`budget-line`) | Season, Area, Project, **Item**, Brand, Model, Category, Priority, Car, Note; per EXPECTED e ACTUAL: Qty, Net unit cost, Net, VAT, Outflow, Cash from, Bought from, VAT %, Purchase date, Arrival date; Paid *(ACTUAL)*. Non le righe dell'area derivata ADMINISTRATION, che non hanno una riga vera |
| budget | Projects (`project`), Sponsors (`fund`), Suppliers (`supplier`), Inflows (`team-inflow`) | come nelle loro pagine, con la Season |
| inventario | Items (`inventory-item`), Stock movements (`stock-movement`), Bills of materials (`component-part`) | come nelle loro pagine |
| nucleo | Categories (`category`), Seasons (`season`) | nome, ordine |
| ponte tesoreria×budget | Orders (`purchase-order`), Payments of lines (`payment-of-line`) | per ultime |

**Non** si pubblicano: utenti, token, storico, impostazioni, tabelle interne di REGISTRY. Le righe sono **di tutte le stagioni**, con la colonna Season. Prima Movements e Budget lines, poi Items; le altre dopo, una alla volta.

## 3. Come entrano nel motore

REGISTRY tiene una riga di `reg_table` per ogni tabella fissa e una di `reg_field` per ogni colonna di base, così viste, filtri, ordinamenti e colori (che parlano per id di campo) funzionano senza cambiare. Tre colonne nuove, tutte facoltative:

| Tabella | Colonna | A cosa serve |
| --- | --- | --- |
| `reg_table` | `fixed_key text unique` | quale scheda mostra |
| `reg_field` | `base_key text` (unica per tabella) | quale colonna di base è; senza, è una colonna aggiunta |
| `reg_record` | `row_id integer` (unico per tabella) | la riga della tabella fissa a cui appartiene questo record-ombra |

**Il record-ombra.** Le colonne aggiunte di una riga fissa, i suoi collegamenti e i suoi file stanno in un `reg_record` con `row_id`: si crea **la prima volta che si scrive** una colonna aggiunta, un collegamento o un file. Così versione, storico, Ctrl+Z, file e collegamenti funzionano come per ogni record, con le loro chiavi esterne. Una riga senza ombra è comunque nell'elenco.

**Gli id.** Nel motore gli id dei record sono unici fra tutte le tabelle (`openRegistry` li tiene in una mappa sola). Una riga con ombra usa l'id dell'ombra; una senza usa un id **solo in memoria**: `-(tableId * 10_000_000 + rowId)`. Non si confonde con le bozze di `withDraft` (da -1 in giù, poche). **Verso l'esterno** (API e sito) l'id di una riga fissa è sempre **il suo `rowId`**.

**Nel motore puro** (`packages/registry`), le modifiche sono poche:
- `Table` prende `fixed?: string`, `Field` prende `base?: string`, `RecordRow` prende `rowId?: number` e `base?: Record<string, unknown>`. I valori di base **non stanno in `data`**: così `saveRecords`, che copia `data`, non li può mai salvare.
- `compute()` e `output()` leggono `record.base[field.base]` quando il campo ha `base`, altrimenti `record.data[field.id]`. I punti sono tre (righe ~122, 244, 255 di `compute.ts`).
- `autonumber` e `RECORD_ID` delle formule usano `rowId ?? id`; `output` di un collegamento dà `rowId ?? id`.
- `combine()` in `access.ts`: un campo con `base` non è **mai** scrivibile, nemmeno per un admin. Per una tabella fissa il livello viene da `viewer.fixed[table.id]` (`read`, `edit`, `manage` o niente), **non** dalle regole di accesso e non dal fatto di essere admin.
- **Un campo che arriva a una tabella fissa che la persona non può vedere è invisibile** (collegamento, lookup, rollup, e formule o codici che li usano): una funzione `reaches(reg, field)` segue la catena. Vale per mostrare, filtrare, ordinare, cercare ed esportare. I **gruppi** delle persone invece si calcolano sui valori veri, uguali per tutti: non devono dipendere da chi guarda.
- Il denaro: le schede danno centesimi interi; REGISTRY li mostra come numero con due decimali (`centesimi / 100`). È **solo per mostrare**: non torna mai ai calcoli.

**Al caricamento** (`loadRegistry`): per ogni tabella fissa richiesta (o raggiunta da un collegamento) si chiamano le sue `rows(db)`, si uniscono le ombre per `row_id`, e le ombre la cui riga non c'è più **si ignorano** (non si cancellano: se Ctrl+Z riporta il movimento, le sue colonne tornano). Una tabella fissa di un modulo spento non si carica e non esiste per nessuno. `loadRegistry` **senza elenco** (lo usa solo `registry.undo.ts`) deve smettere di caricare tutto: si passa l'elenco delle tabelle delle righe da annullare.

## 4. Permessi

- **Vedere:** `canRead` della scheda. Chi oggi non vede il registro non vede Movements, né in elenco né per indirizzo (403), né attraverso un collegamento.
- **Aggiungere colonne e viste:** `canManage`.
- **Scrivere una colonna aggiunta:** chi può cambiare quella riga oggi (`editable`), controllato **di nuovo dentro la transazione**.
- **Mai, su una tabella fissa:** regole di accesso, moduli, viste pubbliche, import, webhook, creare o cancellare righe, duplicare o cancellare la tabella. Il server risponde 400 «This is a table of the site: …», non basta nascondere i pulsanti.
- **Persone non entrate** (moduli e viste pubbliche delle tabelle del team): `viewer.fixed` è vuoto, quindi nessun dato fisso esce, nemmeno per lookup.
- **Token** (n8n): agiscono come la persona scelta, e vedono ciò che vede lei.

## 5. Le colonne aggiunte nelle pagine dei moduli

Le pagine non conoscono REGISTRY, e devono funzionare anche se è spento. Quindi **l'indirizzo è del nucleo, la scatola è di REGISTRY**:
- nel nucleo, `platform/extras/`: due porte (`definePort`) di proprietà `platform`, riempite da REGISTRY nel suo contratto e chieste con **`ALL_ACTIVE`**, così rispondono anche a modulo spento;
  - `extraColumns({ table, user }) → { columns, values }`: le colonne aggiunte che la persona vede (nome, tipo in parole del nucleo, scelte con colore, se si scrive da qui) e i valori per `rowId`;
  - `saveExtras({ tx, table, rowId, values, user })`: salva dentro la transazione di chi chiama.
- `GET /api/extras/:table` e `PUT /api/extras/:table/:rowId`. (Aggiungere `extras` a `CORE` in `routes.test.ts`.)
- `keepExtras(tx, actor, table, rowId, values)` in `platform.public.ts`: la chiamano i servizi dei moduli nella **stessa transazione** del loro salvataggio, così un movimento nuovo con le sue colonne aggiunte è **un salvataggio solo** (e un solo Ctrl+Z).
- Nel sito, `platform/extras.tsx`: `useExtras(table)` (una query per tabella), `<ExtraCell>` (legge, e si modifica sul posto con `EditCell`/`CheckCell`), `<ExtraFields>` (nei moduli).
- Dalle pagine si scrivono i tipi semplici: testo, testo lungo, numero, data, spunta, scelta, indirizzo, mail, telefono. Gli altri (collegamento, file, formula, lookup…) si leggono, con un rimando a REGISTRY se è acceso.
- Una colonna aggiunta ha **«Show in the page»** (`options.inPages`, di base sì; no per quelle nate come inverso di un collegamento).

---

# Le istruzioni

## 6. Prima di cominciare

- Controlla `git status` e `git log`: il 1° dicembre il ramo era pulito su `0091aae`, con 47 migrazioni. Il lavoro sui conti e sui colori ([etichette.md](etichette.md)) tocca gli stessi file della tesoreria: **non farli in contemporanea**. L'ordine consigliato all'utente è: conti e colori, poi §7, poi le tappe.
- **Regole del progetto:** piano già approvato in chat («si vai», 1° dicembre); se qualcosa va cambiato ci si ferma e si chiede. I commit li fa solo l'utente. Italiano con l'utente e nei documenti, inglese nel codice. Niente dati reali nei file tracciati. Soldi in centesimi. La soluzione più piccola che funziona.
- **L'utente deve ancora dire** quali richieste ha fatto la tesoreria (il suo foglio non è accessibile). Se arriva una copia in `fonti/`, controllare che ogni richiesta rientri in §1 prima di iniziare la tappa 2.
- Fra le tappe ci si ferma e si fa vedere all'utente.

## 7. A parte: le righe del rendiconto modificabili

Indipendente dal resto, piccola, si può fare per prima. Oggi le 70 righe di FINANCIAL STATEMENT sono nel codice (`getStatementLayout` in `statement.service.ts`, voce 9 di [hardcoded-registry.md](hardcoded-registry.md)).

1. **Tabelle** (tesoreria): `statement_row` (`id`, `position`, `kind` fra `title`, `voce`, `sum`, `result`, `blank`, `label`, `bold`, `total`, `voce_id` facoltativa su `cash_category`, `plus_id` e `minus_id` facoltative su `statement_row`) e `statement_sum` (`sum_id`, `row_id`, unica). Chiavi esterne `DEFERRABLE INITIALLY IMMEDIATE`, trigger dello storico, righe di partenza identiche a quelle di oggi. L'elenco di partenza resta in un file (`STATEMENT_DEFAULTS`), usato dalla migrazione, da `resetData` e dalla prova del foglio vero in `tools/import-xlsx`, che deve restare verde.
2. **`voce_id`:** la migrazione lo trova per nome con la stessa regola di `voceKey` (maiuscole e spazi non contano). Le righe senza una Voce corrispondente restano vuote. Così **rinominare una Voce non la fa uscire dal rendiconto**, come succede oggi.
3. **Motore** (`packages/calc/src/statement.ts`): il minimo: `StatementSpec` di tipo `voce` prende `voce?: string`, il nome da cercare quando è diverso dall'etichetta. `sectionsOfVoci`, usata da ADMINISTRATION, segue la stessa regola: controllare che le sezioni di ADMINISTRATION non cambino.
4. **Servizio e pagina:** Settings › Register, pannello «Financial statement» per chi ha `canManageCash`: trascinamento, etichetta, grassetto, la Voce (lista con ricerca), cosa somma (scelta multipla delle righe), risultato (più, meno). In cima, **le Voci che nessuna riga conta**.
5. **Controlli del server:** una somma non può contenere se stessa, nemmeno passando da altre; una Voce in una riga sola; una riga usata da una somma o dal risultato non si toglie (409, dicendo da chi); almeno un'etichetta.
6. **La prova che conta:** prima e dopo, il rendiconto di ogni anno e stagione del database di sviluppo è **identico al centesimo**, riga per riga.

## 8. Le tappe

### Tappa 1: vedere

1. **Nucleo:** `FixedTable` e `fixedTables` in `platform.public.ts` (§2).
2. **Migrazione:** le tre colonne di §3. Nessun dato cambia.
3. **`ensureFixedTables()`** in `modules/registry/fixed.service.ts`: per ogni scheda dichiarata crea la riga di `reg_table` (con una vista `grid` «All») e le righe di `reg_field` che mancano; aggiunge le colonne di base nuove; **non** tocca i nomi cambiati dalle persone; una colonna sparita dalla scheda resta, nascosta e vuota. Se il nome della tabella c'è già (una tabella del team si chiama «Sponsors»), prende «Sponsors (Budget)». Idempotente, con un blocco consultivo della transazione; si chiama all'avvio (`onReady` in `buildApp`) e in `resetData` delle prove. Queste scritture non hanno autore e non si annullano.
4. **Motore e caricamento:** §3 e §4. Le prove del motore che ci sono devono passare **senza modifiche**: chi non usa `fixed` non vede differenze.
5. **REGISTRY server:** elenco, tabella, record, conteggi, nomi, collegamenti, esportazioni (CSV, JSON, iCal) con le righe fisse; `id` verso l'esterno = `rowId`; ogni scrittura su una tabella fissa rifiutata (§4), tranne viste, nome, icona, descrizione, ordine e **nome** dei campi di base.
6. **Schede:** `cash-entry` nella tesoreria e `budget-line` nel budget, ognuna in un file suo (`treasury.fixed.ts`, `budget.fixed.ts`) letto dal contratto. Devono usare **le stesse funzioni delle pagine** (`loadRegister`, `registerTimeline`, `computedSeason`), mai una seconda versione del calcolo. Poi le altre tabelle di §2.
7. **Sito:** in REGISTRY le sezioni Treasury, Budget, Inventory con il lucchetto; nel **menù laterale restano solo le tabelle del team** (con quindici in più non si leggerebbe), e quelle fisse si trovano in REGISTRY e con Ctrl+K. In `TablePage` e `RecordPanel`, per una tabella fissa: niente «New record», import, moduli, accessi, webhook; le celle di base non si aprono; un rimando alla pagina del modulo. I valori con un'etichetta (`label`) si mostrano con il loro colore.
8. **Prove.** Motore: valori di base letti da `base`, mai scrivibili, formule e rollup che li usano, id in memoria, `rowId` in uscita, campo che arriva a una tabella nascosta invisibile anche in filtro e ricerca, gruppi indipendenti da chi guarda. Server: chi vede cosa (admin, pm, pm Treasury, viewer, non entrato, token); Movements invisibile a chi non ha `canManageCash`, anche da un lookup e da una vista pubblica; ogni scrittura 400; righe uguali alle pagine (i Progressivi di `cash-entry` = quelli di `GET /register`; gli OUTFLOW di `budget-line` = quelli del foglio dell'area); modulo spento → tabella 404 e nessuna chiamata alle sue `rows` (`combinations.routes.test.ts`); `ensureFixedTables` due volte non cambia niente.
9. **Velocità:** aggiungere al benchmark `registry: movements` e `registry: budget lines`. Soglia: **150 ms** alla taglia reale. Se Budget lines la supera (calcola ogni stagione), le stagioni chiuse si caricano solo se chieste: fermarsi e dirlo all'utente prima. Nota: `byTable` in `compute.ts` copia la lista a ogni riga (`[...(out.get(…) ?? []), item]`): con migliaia di righe va cambiato in un `push`.

### Tappa 2: aggiungere colonne

1. **REGISTRY:** «Add a field» su una tabella fissa per chi ha `canManage`. Tutti i tipi tranne il collegamento (tappa 3). I campi di base nella gestione hanno il lucchetto e solo il nome si cambia.
2. **Scrivere una colonna aggiunta:** dalla griglia e dal pannello di REGISTRY. `fixedRecord(w, tableId, rowId)` trova o crea l'ombra (`insert … on conflict (table_id, row_id) do nothing`, poi rilegge) e poi passa dal `saveRecords` di sempre, con `editable` controllato nella transazione. `addDefaults` salta i campi di base. Obbligatorio e unico valgono anche qui, ma «obbligatorio» **non** può bloccare un movimento fatto dalle pagine: si controlla solo quando si scrive una colonna aggiunta.
3. **File allegati** (per esempio la fattura): dal pannello di REGISTRY, creando l'ombra. Commenti: fuori.
4. **Nelle pagine** (§5), in quest'ordine: CASH REGISTER (colonne dopo SPONSORSHIP, e «New movement» / «Change movement»), poi il budget (All columns dopo NOTE, `LineDetail`, `NewLine`), poi le altre se l'utente le vuole. `createEntry`, `updateEntry`, `createLine`, `updateLine` accettano `extras` e chiamano `keepExtras`. `MovementRow` è `memo`: colonne e valori devono restare gli stessi oggetti. I `colSpan` si calcolano.
5. **Ctrl+Z:** `registry.undo.ts` per un record-ombra controlla `editable` della scheda, non le regole di REGISTRY. Un movimento nuovo con colonne aggiunte si annulla in un colpo; un movimento cancellato e riportato ritrova le sue colonne.
6. **Download ed Excel** delle pagine portano anche le colonne aggiunte.
7. **Prove:** permessi per riga (pm solo le sue aree, stagione chiusa, tesoreria); REGISTRY spento: le pagine leggono e scrivono lo stesso, `/api/registry/…` risponde 404; un salvataggio con un valore non valido non salva nemmeno il movimento; due persone insieme sulla stessa riga mai toccata (una sola ombra); storico e Ctrl+Z; i totali di TOTAL, CASH FLOW, BANK e rendiconto **non cambiano** con colonne aggiunte numeriche piene.

### Tappa 3: collegare

1. Il campo **collegamento** fra una tabella del team e una fissa, e fra due fisse. `reg_link` punta alle ombre: collegare una riga senza ombra la crea. In scrittura gli id che arrivano sono `rowId` se la tabella collegata è fissa: si traducono in un punto solo.
2. L'inverso su una tabella fissa nasce con `inPages: false`.
3. Per cambiare un collegamento serve poter modificare **il record da cui lo si cambia**, e vedere la tabella collegata.
4. Cancellata una riga fissa, i suoi collegamenti spariscono dalla vista e tornano con Ctrl+Z.
5. Da qui la tesoreria può farsi da sola «Scadenze» e «Stato patrimoniale», con i moduli di REGISTRY.
6. **Prove:** collegare nei due versi, lookup e rollup verso colonne di base (per esempio la somma degli importi dei movimenti di un rimborso), invisibilità a chi non vede la tabella fissa, cancellazione e ritorno, velocità di People se ha un collegamento verso Movements (si carica tutta la tabella fissa).

### Fuori da questo lavoro
Modificare le colonne di base da REGISTRY (tappa 4, da decidere dopo); colonne aggiunte nei calcoli; moduli, webhook, viste pubbliche e commenti sulle tabelle fisse; un costruttore di interfacce; creare righe fisse da REGISTRY.

## 9. Come si capisce che una tappa è finita

- [ ] Tipi e suite verdi (motore, REGISTRY, API, sito), prove di architettura **senza eccezioni nuove**.
- [ ] Nel browser, da admin, da pm con Treasury, da User e da viewer: ognuno vede in REGISTRY solo ciò che vede nelle pagine.
- [ ] Una vista salvata su Movements (filtro per Voce, gruppo per mese, somma di Importo) dà gli stessi numeri di CASH REGISTER.
- [ ] Budget, tesoreria, inventario spenti uno alla volta: le loro tabelle spariscono da REGISTRY, niente errori.
- [ ] Le pagine dei moduli sono come prima (tappa 1) o con in più le colonne aggiunte (tappa 2), e non più lente di [prestazioni.md](prestazioni.md).
- [ ] Tema chiaro e scuro, telefono.
- [ ] Il database di sviluppo è stato copiato prima della migrazione; le righe di prova sono state tolte, anche dallo storico.

**Mutazioni da provare** (devono far cadere almeno una prova): togliere il controllo `canRead`; lasciare scrivibile un campo di base per l'admin; unire i valori di base in `data`; chiedere le porte delle colonne aggiunte con `currentActive()` invece di `ALL_ACTIVE`; togliere `editable` dalla transazione.

## 10. Documenti e comandi

**Documenti nello stesso lavoro:** [anagrafiche.md](anagrafiche.md) (§2 principi, §3 dati, §7 permessi, §10 API, §11 interfaccia, §12 limiti, §14 codice), [anagrafiche-architettura.md](anagrafiche-architettura.md) (una decisione nuova, D6, che rimanda qui), [moduli-architettura.md](moduli-architettura.md) e [moduli.md](moduli.md) (la dichiarazione `fixedTables`, le porte delle colonne aggiunte, come un modulo nuovo pubblica le sue tabelle), [registro-di-cassa.md](registro-di-cassa.md), [schema-database.md](schema-database.md), [accesso-e-storico.md](accesso-e-storico.md), [impostazioni.md](impostazioni.md) (rendiconto), [hardcoded-registry.md](hardcoded-registry.md) (la voce 9 diventa implementata), [prestazioni.md](prestazioni.md), [collaudo.md](collaudo.md), [avvio.md](avvio.md). A lavoro finito questo file perde la seconda metà e [todo.md](todo.md) la sua riga.

```bash
docker compose exec -T api sh -c "cd /app/packages/registry && npx tsc --noEmit -p . && npx vitest run"
```
```bash
docker compose exec -T api sh -c "cd /app/apps/api && npx tsc --noEmit -p . && npx vitest run"
```
```bash
docker compose exec -T web sh -c "cd /app/apps/web && npx tsc --noEmit -p . && npx vitest run"
```
```bash
docker compose exec -T db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > copia-erp-prima-tabelle-fisse.dump
```
```bash
docker compose exec -T api sh -c "cd /app/apps/api && pnpm db:migrate && pnpm db:roles"
```
