# Com'è organizzato il database

Le **60 tabelle** di PostgreSQL, disegnate (47 dell'ERP e le 13 delle anagrafiche, sezione 6bis; contate il 1 dicembre 2026, con `label` e `priority` delle etichette, `cash_year` e `cash_account` del registro). La fonte vera è la cartella [apps/api/src/db/schema/](../apps/api/src/db/schema) (un file per proprietario: `platform`, `budget`, `treasury`, `inventory`, `registry` e i ponti `treasury-budget`, `inventory-budget` e `registry-access`) (e le migrazioni in `apps/api/drizzle/`): se cambia lo schema, questo documento va aggiornato nello stesso lavoro. Per le regole di business di ogni area si vedano i documenti indicati in ogni sezione; per l'elenco in tabella e la descrizione di ogni colonna, [architettura.md](architettura.md) (Modello dati).

**Come leggere i diagrammi.** Ogni riquadro è una tabella con le colonne che contano (chiave `PK`, chiave esterna `FK`); le altre sono nei file di `db/schema/`. Le linee sono le chiavi esterne con la loro cardinalità («zampa di gallina»):

| Simbolo | Significa |
| --- | --- |
| `\|\|` | esattamente uno |
| `\|o` | zero o uno |
| `o{` | zero o molti |
| `\|{` | uno o molti |

Esempio: `project ||--o{ budget_line` = un progetto ha zero o più voci, e una voce è di un solo progetto.

## 1. La mappa: sette gruppi e i ponti fra loro

**Tutte le chiavi esterne sono `DEFERRABLE INITIALLY IMMEDIATE`** (migrazione `0045`, 30 novembre 2026): si controllano subito come prima, ma Ctrl+Z le rinvia al commit per rimettere le righe in qualunque ordine ([accesso-e-storico.md](accesso-e-storico.md), §8.5). **Una chiave esterna nuova va resa rinviabile nella sua migrazione** (`ALTER TABLE … ALTER CONSTRAINT … DEFERRABLE INITIALLY IMMEDIATE`): una prova dell'API lo controlla.

Dentro un gruppo le tabelle sono unite da chiavi esterne (sezioni 2–6). **Fra i gruppi i ponti sono pochi**, ed è qui che si capisce cosa è collegato a cosa. Una linea tratteggiata è un collegamento **per nome** (un testo che deve coincidere con un elenco), non una chiave esterna (sezione 7).

```mermaid
flowchart LR
  bud["<b>Budget</b><br/>season, area, project,<br/>budget_line, line_figures,<br/>line_fund, supplier"]
  fon["<b>Fondi e CASH FLOW</b><br/>fund, fund_contract,<br/>team_inflow, bank_snapshot"]
  reg["<b>Registro di cassa</b><br/>cash_entry, cash_entry_line,<br/>cash_opening, cash_year, cash_category,<br/>cash_method, cash_account"]
  inv["<b>Inventario</b><br/>inventory_item, item_type,<br/>item_type_param, item_param_value,<br/>item_image, item_datasheet,<br/>item_datasheet_file,<br/>stock_movement, component_part"]
  acc["<b>Accesso e storico</b><br/>app_user, user_area, user_flag, audit_log"]
  set["<b>Impostazioni e liste</b><br/>category, category_field,<br/>vat_rate, unit, location, setting"]
  ana["<b>Anagrafiche</b><br/>reg_table, reg_field, reg_view,<br/>reg_record, reg_link, reg_file,<br/>reg_webhook(_log), reg_comment,<br/>reg_settings, role_sync,<br/>app_secret, api_token"]

  fon -->|"season_id<br/>(fund, team_inflow, bank_snapshot)"| bud
  bud -->|"line_fund.fund_id<br/>chi paga una voce"| fon
  reg -->|"cash_entry_line.line_id<br/>quale uscita ha pagato quale voce"| bud
  fon -->|"inflow_receipt<br/>quale entrata ha ricevuto un inflow"| reg
  inv -->|"receipt_line, movement_project,<br/>item_make_project (del ponte)<br/>stock_movement: car_season_id<br/>inventory_item e item_type: area_id"| bud
  acc -->|"user_area.area_id"| bud
  inv -->|"item_datasheet.uploaded_by"| acc
  bud -.->|"per nome:<br/>category, aliquote"| set
  inv -.->|"per nome:<br/>category, unit, location"| set
  ana -->|"reg_record.created_by / updated_by,<br/>reg_file.uploaded_by, api_token.user_id"| acc
```

In parole, i cinque ponti che contano:

1. **Stagione → tutto il budget e i soldi.** `season` è la radice: progetti, fondi, inflow e BANK sono di una stagione. Il registro di cassa **non** ha stagione (è dell'anno solare) e l'inventario nemmeno.
2. **Fondo → riga del budget** (`line_fund`): chi paga una riga in una fase.
3. **Registro → riga del budget** (`cash_entry_line`): quale uscita ha pagato quale riga.
4. **Registro → inflow** (`inflow_receipt`, tabella del ponte tesoreria×budget dal 27 novembre 2026; prima era la colonna `team_inflow.cash_entry_id`): quale entrata ha ricevuto un inflow atteso.
5. **Inventario → budget** (`receipt_line`, `movement_project`, `item_make_project`, tabelle del ponte inventario×budget dal 27 novembre 2026; prima erano le colonne `stock_movement.budget_line_id`, `stock_movement.project_id` e `inventory_item.make_project_id`): un arrivo completa una riga, un movimento si attribuisce a un progetto, un articolo fatto da noi parte da un progetto in «Make new».

## 2. Budget

Stagioni, aree, progetti, voci e le loro cifre. Una voce ha **al più due righe di cifre** (`line_figures`, una per fase: `estimate` e `actual`); una fase senza riga vale tutti zeri. Le regole: [come-funziona.md](come-funziona.md), [stagioni-anni-fiscali-e-macchine.md](stagioni-anni-fiscali-e-macchine.md).

```mermaid
erDiagram
  season {
    integer id PK
    text name "2026-2027, unico"
    date starts_on
    date ends_on
    text car "la macchina della stagione"
    boolean read_only "sola lettura"
  }
  area {
    integer id PK
    text code "slug, unico"
    text name
    integer position
    boolean derived "calcolata dal registro, sola lettura"
  }
  project {
    integer id PK
    integer season_id FK
    integer area_id FK
    text name
    text owner_name
    integer position
  }
  budget_line {
    integer id PK
    integer project_id FK
    integer car_season_id FK "macchina di un'altra stagione"
    text item
    text brand "marca di ciò che si compra, facoltativa"
    text model "modello, facoltativo"
    text category "per nome (sezione 7)"
    text priority
    integer version "blocco ottimistico"
  }
  line_figures {
    integer id PK
    integer line_id FK
    integer supplier_id FK
    phase phase "estimate o actual"
    numeric quantity
    numeric unit_net_cost "senza IVA; 0 se il prezzo è con IVA"
    numeric unit_gross_cost "con IVA; vuoto = il prezzo è senza IVA"
    sponsor_type sponsor_type "none, total"
    numeric vat_rate
    date purchase_date
    date arrival_date
  }
  line_fund {
    integer id PK
    integer figures_id FK
    integer fund_id FK
    integer position "ordine di prelievo"
  }
  supplier {
    integer id PK
    text name "unico senza maiuscole"
  }
  fund {
    integer id PK
  }

  season ||--o{ project : "ha"
  area ||--o{ project : "contiene"
  project ||--o{ budget_line : "ha le voci"
  season |o--o{ budget_line : "car_season_id"
  budget_line ||--o{ line_figures : "una per fase"
  supplier |o--o{ line_figures : "comprato da"
  line_figures ||--o{ line_fund : "pagata da"
  fund ||--o{ line_fund : "paga"
```

- Cancellare un **progetto** cancella le sue voci, le loro cifre e i fondi di quelle cifre (cascata). Cancellare una voce, idem.
- `fund` è solo accennata qui: è disegnata nella sezione 3.
- Una voce paga con uno o più fondi **in ordine** (`position`): il successivo paga ciò che il precedente non copre ([sponsor-e-fondi.md](sponsor-e-fondi.md)).

## 3. Fondi e CASH FLOW

Gli sponsor sono **fondi virtuali** (o in cassa); il fondo del team è uno solo per stagione. I soldi che arrivano al team (gli inflow) e il BANK stanno qui, indipendenti dai fondi. Regole: [sponsor-e-fondi.md](sponsor-e-fondi.md).

```mermaid
erDiagram
  season {
    integer id PK
  }
  fund {
    integer id PK
    integer season_id FK
    text name "unico per stagione"
    fund_kind kind "team o external"
    fund_type type "fund, gift, gift_vat"
    numeric vat_rate "aliquota dello sponsor"
    text group_name "fondi dello stesso gruppo"
    boolean unlimited "fondo senza limite: niente contratti"
  }
  fund_contract {
    integer id PK
    integer fund_id FK
    phase phase
    numeric amount "il valore del fondo"
    date inflow_date
  }
  line_fund {
    integer id PK
    integer fund_id FK
    integer figures_id FK
  }
  team_inflow {
    integer id PK
    integer season_id FK
    phase phase "estimate o actual"
    text source_name
    numeric amount
    date inflow_date
    boolean sponsorship "paga l'IVA dell'11%"
  }
  inflow_receipt {
    integer id PK
    integer inflow_id FK "unico"
    integer entry_id FK "unico: l'entrata del registro che l'ha ricevuto"
  }
  bank_snapshot {
    integer id PK
    integer season_id FK "uno per stagione"
    numeric amount
    date as_of_date
  }
  cash_entry {
    integer id PK
  }

  season ||--o{ fund : "ha"
  fund ||--o{ fund_contract : "uno per fase"
  fund ||--o{ line_fund : "paga le voci"
  season ||--o{ team_inflow : "riceve"
  season ||--o| bank_snapshot : "BANK scritto a mano"
  team_inflow ||--o| inflow_receipt : "ricevuto da"
  cash_entry ||--o| inflow_receipt : "ha ricevuto"
```

- **Un solo fondo del team per stagione** e **un contratto per fondo e fase**: sono vincoli del database (indice unico parziale su `kind = 'team'`, unicità di `fund_id + phase`).
- Il fondo del team è «semplice»: niente tipo speciale, aliquota o gruppo (un controllo lo impone); l'aliquota IVA si sceglie sulla singola voce.
- `inflow_receipt` lega un inflow all'entrata del registro che l'ha ricevuto, ed è **unica da tutte e due le parti**: un'entrata riceve al più un inflow e un inflow ha al più un'entrata. Se si cancella l'entrata (o l'inflow) la riga sparisce (`ON DELETE CASCADE`) e l'inflow torna «non ricevuto». Prima del 27 novembre 2026 era la colonna `team_inflow.cash_entry_id` (migrazione `0041`).
- `bank_snapshot` serve solo finché il BANK si scrive a mano: con un saldo iniziale nel registro il BANK viene dal registro e questa riga non conta.

## 4. Registro di cassa

Il fondo del team: ogni movimento su un conto (Cassa, Banca, Paypal e quelli aggiunti in Settings). **I saldi non si salvano mai**: i progressivi si ricalcolano dai movimenti a ogni lettura. Regole: [registro-di-cassa.md](registro-di-cassa.md).

```mermaid
erDiagram
  cash_entry {
    integer id PK
    date entry_on
    text description
    integer category_id FK "la Voce"
    integer method_id FK "il metodo di pagamento"
    text account FK "la chiave del conto"
    numeric amount "con segno: + entrata, - uscita"
    boolean invoice_checked
    boolean sponsorship "solo le entrate"
  }
  cash_category {
    integer id PK
    text name "unico senza maiuscole"
    integer position
    boolean sponsorship "valore di partenza"
    text scope "project, outside o ignore"
  }
  cash_method {
    integer id PK
    text name "unico senza maiuscole"
    integer position
  }
  cash_opening {
    integer id PK
    integer year
    text account FK "la chiave del conto"
    numeric amount "saldo al 1 gennaio"
  }
  cash_account {
    integer id PK
    text key "unica, non cambia mai"
    text name "unico senza maiuscole"
    integer position
    boolean in_total "conta nel totale e nel BANK"
    boolean closed "non si sceglie più"
  }
  cash_year {
    integer id PK
    integer year "aggiunto a mano, unico"
  }
  cash_entry_line {
    integer id PK
    integer entry_id FK
    integer line_id FK
    numeric amount "quanto ha pagato di quella voce"
  }
  budget_line {
    integer id PK
  }
  team_inflow {
    integer id PK
  }
  inflow_receipt {
    integer id PK
    integer inflow_id FK
    integer entry_id FK
  }

  cash_category |o--o{ cash_entry : "Voce"
  cash_method |o--o{ cash_entry : "metodo"
  cash_account ||--o{ cash_entry : "conto (per key)"
  cash_account ||--o{ cash_opening : "conto (per key)"
  cash_entry ||--o{ cash_entry_line : "paga"
  budget_line ||--o{ cash_entry_line : "è pagata da"
  cash_entry |o--o| team_inflow : "ha ricevuto"
```

- `cash_account` (migrazione `0048`, 1 dicembre 2026): i conti, una lista di Settings. I movimenti e i saldi tengono la sua **`key`** (non l'id: le risposte dell'API danno i saldi per chiave), che non cambia mai; le due chiavi esterne puntano a `key`. Era l'enum `cash_account` (`cash`, `bank`, `paypal`): la migrazione è scritta a mano perché enum e tabella hanno lo stesso nome ([registro-di-cassa.md](registro-di-cassa.md), §4 «I dati»).
- `label` (migrazione `0046`, nel nucleo): il nome e il colore che un admin ha scelto per un valore (`kind`, `key` unici insieme; `name` solo per gli stati; `color` vuoto in una lista vuol dire «nessun colore», scelto). Senza chiavi esterne: una voce cancellata lascia la sua riga, che non si mostra. La migrazione `0049` ci scrive i colori di partenza di Voci, metodi e conti ([etichette.md](etichette.md)). `priority` (migrazione `0046`, del budget): le priorità, nome unico e `position`; le righe del budget ne tengono il nome.
- `item_type.hidden_params` (i parametri dei padri che il tipo non ha), `item_type.default_location` (codice di un luogo, chiave esterna che si svuota se il luogo si cancella) e `unit.whole` (si conta a pezzi interi): migrazione `0051`, che aggiunge anche il genere `link` ai parametri ([inventario.md](inventario.md), §23).
- `reg_table.fixed_key` e `reg_field.base_key` (migrazione `0050`): una tabella del sito mostrata in REGISTRY e le sue colonne, con le chiavi che dà il loro modulo (uniche; vuote per le tabelle del team). I record non sono in `reg_record` ([registry-tabelle-fisse.md](registry-tabelle-fisse.md), §1bis).
- `cash_opening` è una riga per **anno e conto** (unica). Un anno senza saldo iniziale proprio riparte dalla chiusura dell'anno prima.
- `cash_year` (migrazione `0047`, 1 dicembre 2026): un anno del registro **aggiunto a mano** («New year»), perché si possa aprire prima che abbia dati; unico, fra 2000 e 2100, senza chiavi esterne, nello storico. Un anno con un movimento o un saldo scritto c'è comunque, senza questa riga ([registro-di-cassa.md](registro-di-cassa.md), §4).
- Un movimento ha **un solo conto** e un importo **mai zero**; la spunta Sponsorship ha senso solo se l'importo è positivo (due controlli del database).
- `cash_entry_line`: l'importo è sempre sopra zero ed è unico per coppia uscita+voce. Le somme (non oltre l'uscita, non oltre la quota del fondo del team) le controlla l'API.
- Cancellare un movimento cancella i suoi collegamenti alle voci (cascata) e libera l'eventuale inflow; cancellare una voce del budget cancella i collegamenti che la riguardano.
- **Gli ordini** (fase D, migrazione `0043`, tabelle del ponte tesoreria×budget): `purchase_order` (`season_id` → `season`, cascata; `name`, unico nella stagione senza maiuscole e non vuoto; `created_at`) e `order_line` (`line_id` → `budget_line`, **unico**: una riga in un ordine al più; `order_id` → `purchase_order`; tutte e due in cascata). Il trigger `order_line_drop_empty_order` toglie un ordine quando ne esce l'ultima riga (tolta, spostata, o cancellata dal budget). Tutte e due nello storico ([registro-di-cassa.md](registro-di-cassa.md), §5.4bis).

## 5. Inventario

Quello che c'è sullo scaffale **non è un numero salvato**: è la somma dei movimenti (`stock_movement`). Un arrivo congela il prezzo; una produzione congela il costo delle parti. Regole: [inventario.md](inventario.md).

```mermaid
erDiagram
  inventory_item {
    integer id PK
    text code "unico se c'è"
    text name "con marca e modello: unici insieme, senza maiuscole"
    text brand "marca, facoltativa"
    text model "modello, facoltativo"
    integer area_id FK "vuoto = tutte le aree"
    integer type_id FK
    text category "per nome (sezione 7)"
    text unit "per nome (sezione 7)"
    item_origin origin "bought o made"
    boolean flammable
    boolean toxic
    boolean carcinogenic
    text make_to "luogo dei pezzi"
    text make_to_spot "punto preciso"
  }
  item_type {
    integer id PK
    text name "Resistor, Op-amp..."
    integer parent_id FK "il tipo di cui è una specie"
    integer area_id FK
    boolean hazards
    integer category_id FK "categoria del budget"
  }
  item_type_param {
    integer id PK
    integer type_id FK
    text name "Resistance, Package..."
    param_kind kind "number, list, text, yesno"
    text unit
    text_array choices
  }
  item_param_value {
    integer id PK
    integer item_id FK
    integer param_id FK
    numeric number "uno solo dei tre"
    text text
    boolean flag
  }
  item_image {
    integer item_id PK
    text mime
    bytea full
    bytea thumb
  }
  item_datasheet {
    integer id PK
    integer item_id FK
    integer uploaded_by FK
    text name
  }
  item_datasheet_file {
    integer datasheet_id PK
    bytea data "il PDF, a parte"
  }
  stock_movement {
    integer id PK
    integer item_id FK
    integer car_season_id FK
    integer built_by FK "la produzione che le ha usate"
    movement_kind kind "receipt, use, transfer, adjustment, disposal, build"
    date occurred_on
    numeric quantity
    text location "per codice (sezione 7)"
    numeric unit_net "solo arrivi e produzioni"
  }
  receipt_line {
    integer id PK
    integer movement_id FK "unico: l'arrivo"
    integer line_id FK "l'acquisto che completa"
  }
  movement_project {
    integer id PK
    integer movement_id FK "unico"
    integer project_id FK
  }
  line_item {
    integer id PK
    integer line_id FK "unico: la lavorazione"
    integer item_id FK "l'articolo su cui è fatta"
  }
  item_make_project {
    integer id PK
    integer item_id FK "unico: solo fatti da noi"
    integer project_id FK "progetto di Make new"
  }
  component_part {
    integer id PK
    integer component_id FK "il componente fatto da noi"
    integer part_id FK "la parte che serve"
    numeric quantity
  }
  area {
    integer id PK
  }
  project {
    integer id PK
  }
  budget_line {
    integer id PK
  }
  season {
    integer id PK
  }
  app_user {
    integer id PK
  }

  area |o--o{ inventory_item : "di quale area"
  area |o--o{ item_type : "di quale area"
  item_type |o--o{ inventory_item : "di che tipo"
  item_type ||--o{ item_type_param : "parametri"
  item_type |o--o{ item_type : "sotto-tipi"
  category |o--o{ item_type : "categoria del budget"
  inventory_item ||--o{ item_param_value : "valori"
  item_type_param ||--o{ item_param_value : "di quale parametro"
  inventory_item ||--o| item_image : "immagine"
  inventory_item ||--o{ item_datasheet : "schede dati"
  item_datasheet ||--|| item_datasheet_file : "il file"
  app_user |o--o{ item_datasheet : "caricata da"
  inventory_item ||--o{ stock_movement : "movimenti"
  inventory_item ||--o| item_make_project : "progetto di Make new"
  project ||--o{ item_make_project : ""
  stock_movement ||--o| movement_project : "per quale progetto"
  project ||--o{ movement_project : ""
  stock_movement ||--o| receipt_line : "completa l'acquisto"
  budget_line ||--o{ receipt_line : ""
  budget_line ||--o| line_item : "fatta su"
  inventory_item ||--o{ line_item : ""
  season |o--o{ stock_movement : "macchina di un'altra stagione"
  stock_movement |o--o{ stock_movement : "built_by"
  inventory_item ||--o{ component_part : "component_id"
  inventory_item ||--o{ component_part : "part_id"
```

- **Distinta dei componenti** (`component_part`): `component_id` è il componente fatto da noi, `part_id` una sua parte. Un componente non può contenere se stesso, e la coppia è unica.
- **Immagini e PDF** stanno in tabelle a parte (`item_image`, `item_datasheet_file`), così elencare gli articoli non legge mai i byte. Non sono nello storico perché sono binari.
- `item_param_value`: **uno solo** fra `number`, `text`, `flag` è pieno (controllo del database). Un numero è salvato nell'unità del parametro, esatto (10 kΩ = 10000).
- `stock_movement.built_by` punta a un'altra riga della stessa tabella: l'uso di una parte da parte di una **produzione**. Annullare la produzione cancella anche quelle righe (cascata).
- **I legami con il budget sono tabelle del ponte inventario×budget** (`db/schema/inventory-budget.ts`, migrazione `0042`, 27 novembre 2026): `receipt_line` (l'acquisto che un arrivo completa: un arrivo al più una riga, una riga in più arrivi), `movement_project` (il progetto di un movimento: un arrivo, un uso, una produzione e le parti che ha preso) e `item_make_project` (il progetto da cui parte «Make new» per un articolo fatto da noi). Ognuna ha il suo `id` per lo storico, il legame è `unique` dalla parte del movimento o dell'articolo, e cancellare la riga o il progetto toglie il legame (`ON DELETE CASCADE`, come il `set null` delle colonne di prima): il movimento resta.
- Tipi, parametri e valori sono quelli di Settings › Item types.

## 6. Accesso, impostazioni e storico

Chi può entrare, le liste e gli interruttori che l'admin sceglie in Settings, e il registro delle modifiche. Regole: [accesso-e-storico.md](accesso-e-storico.md), [impostazioni.md](impostazioni.md).

```mermaid
erDiagram
  app_user {
    integer id PK
    text email "unica senza maiuscole"
    text name
    user_role role "admin, pm (User), viewer"
    boolean active
  }
  user_flag {
    integer id PK
    integer user_id FK
    text flag "una spunta del pm: treasury, sponsors… (le dichiarano i moduli)"
  }
  user_area {
    integer id PK
    integer user_id FK
    integer area_id FK
  }
  area {
    integer id PK
    text code
  }
  audit_log {
    bigint id PK
    timestamptz at
    integer actor_id "senza chiave esterna"
    text table_name
    integer row_id
    text action "insert, update, delete"
    jsonb before
    jsonb after
    bigint change_id "il salvataggio (Ctrl+Z)"
  }
  category {
    integer id PK
    text name
    integer position
    boolean on_shelf "falso: non va sullo scaffale"
  }
  category_voce {
    integer id PK
    integer category_id FK "unico"
    integer voce_id FK "la Voce da cui parte un pagamento per quella categoria"
  }
  category_field {
    integer id PK
    integer category_id FK "vuoto = senza categoria"
    text field
  }
  vat_rate {
    integer id PK
    numeric rate "0-100"
  }
  unit {
    integer id PK
    text name
  }
  location {
    integer id PK
    text code "non cambia mai"
    text room "stanza"
    text shelf "scaffale, facoltativo"
    text level "ripiano, facoltativo"
  }
  setting {
    integer id PK "sempre 1"
    numeric variance_threshold
    text vat_base_when_total_sponsor
    numeric inflow_vat_rate
    text bank_compare_summary
    text bank_compare_timeline
    boolean edit_on_phone "se dal telefono si può modificare"
  }

  app_user ||--o{ user_area : "aree del pm"
  app_user ||--o{ user_flag : "spunte del pm"
  area ||--o{ user_area : "chi la cambia"
  category |o--o{ category_field : "campi mostrati"
  cash_category |o--o{ category : "Voce di partenza"
```

- `user_area` serve solo ai `pm`; `app_user` non si cancella (si **disattiva**), così lo storico continua a puntare a una persona.
- `audit_log` **non ha chiavi esterne di proposito**: lo storico deve sopravvivere a tutto, anche a una riga cancellata o a una persona rimossa. `actor_id` vuoto = non una persona collegata (il seed, l'importer). Lo scrivono dei **trigger** del database nella stessa transazione della modifica: una modifica e la sua storia non possono divergere. `change_id` (migrazione `0044`, con indice) è il numero del **salvataggio** a cui la riga appartiene, preso dalla sequenza `change_seq`: le righe con lo stesso numero si annullano insieme con Ctrl+Z; vuoto per le scritture che non si annullano e per quelle fuori dall'API ([accesso-e-storico.md](accesso-e-storico.md), §8.4).
- `setting` ha **una sola riga** (controllo `id = 1`).

## 6bis. Anagrafiche (REGISTRY)

Regole: [anagrafiche.md](anagrafiche.md). Le tabelle che le persone creano **non** sono tabelle del database: sono righe di `reg_table`, i loro campi righe di `reg_field`, i loro record righe di `reg_record` con i valori in `data` (JSONB, per id del campo). Così l'utente del database dell'API non ha bisogno di diritti sulla struttura e lo storico funziona da solo.

```mermaid
erDiagram
  reg_table ||--o{ reg_field : "campi"
  reg_table ||--o{ reg_view : "viste e moduli"
  reg_table ||--o{ reg_record : "record"
  reg_table ||--o{ reg_webhook : "webhook"
  reg_webhook ||--o{ reg_webhook_log : "chiamate"
  reg_field ||--o{ reg_link : "campo che possiede il collegamento"
  reg_record ||--o{ reg_link : "record_id"
  reg_record ||--o{ reg_link : "target_id"
  reg_record ||--o{ reg_file : "allegati"
  reg_record ||--o{ reg_comment : "commenti"
  reg_field ||--o{ reg_file : "campo"
  reg_table |o--o| reg_settings : "people_table_id"
  reg_field |o--o| reg_settings : "email_field_id"
  reg_view |o--o{ role_sync : "gruppi dei ruoli"
  app_user ||--o{ api_token : "agisce come"
  reg_table {
    integer id PK
    text name "unico senza maiuscole"
    text section "il gruppo nel menù"
    integer primary_field_id "il campo che dà il nome ai record"
    jsonb access "le regole dei permessi"
  }
  reg_field {
    integer id PK
    integer table_id FK
    text name "unico nella tabella"
    text type
    jsonb options "dipendono dal tipo"
    boolean required
    boolean unique_values
  }
  reg_view {
    integer id PK
    integer table_id FK
    text name
    text type "grid, form, gallery, kanban, calendar, timeline, map"
    text slug "indirizzo di un modulo o di una vista pubblica"
    jsonb config "filtro, ordinamenti, campi, gruppo, modulo"
  }
  reg_record {
    integer id PK
    integer table_id FK
    jsonb data "i valori, per id del campo"
    integer version "blocco ottimistico"
    integer created_by FK
    integer updated_by FK
  }
  reg_link {
    integer id PK
    integer field_id FK "il campo che possiede la coppia"
    integer record_id FK
    integer target_id FK
    integer position
  }
  reg_file {
    integer id PK
    integer record_id FK
    integer field_id FK
    text name
    text mime
    bytea data "letto solo per aprire il file"
  }
```

- `reg_table.primary_field_id` non è una chiave esterna (farebbe un anello con `reg_field`): la controlla il servizio.
- I riferimenti dentro i JSONB (`access`, `options`, `config`: campi, gruppi, viste) li controlla il servizio a ogni modifica. Cancellare un campo pulisce viste e regole, ed è rifiutato finché un lookup, una formula, il nome dei record, una regola o le impostazioni lo usano.
- `reg_settings` e `role_sync` hanno **una sola riga** (controllo `id = 1`), creata dalla migrazione.
- `app_secret` tiene i segreti che il server si crea da sé (la chiave dei link personali dei moduli).
- Migrazione `0036_registry_more.sql`:
  - `reg_comment` ha `edited_at`, `resolved_at` e `resolved_by` (commenti modificati e risolti);
  - `reg_webhook` ha `options` (jsonb: metodo, intestazioni, modello del corpo, campi, «quando»);
  - il resto delle novità prese da NocoDB (tipi di campo, valori predefiniti, colori, password delle viste pubbliche) sta nei JSONB che c'erano già.
- Migrazione `0037_registry_map.sql`: `reg_view.type` ammette anche `map`.

## 7. Collegamenti che non sono chiavi esterne

Alcuni elenchi si scrivono **come testo** nelle altre tabelle e si controllano nei servizi, non nel database. Succede perché nacquero come valori del codice (regola 4 di `CLAUDE.md`) e poi diventarono tabelle.

| Dove | Cosa contiene | Con quale elenco deve coincidere |
| --- | --- | --- |
| `budget_line.category`, `inventory_item.category` | il nome della categoria | `category.name` |
| `budget_line.priority` | il nome di una riga di `priority` | la lista di Settings › Budget (dalla `0046`) |
| `line_figures.vat_rate`, `fund.vat_rate` | l'aliquota in percento | un valore di `vat_rate.rate` |
| `inventory_item.unit` | pcs, m, kg… | `unit.name` |
| `stock_movement.location`, `to_location` | il **codice** del posto (`s1-r2`) | `location.code` (non cambia mai) |
| `audit_log.actor_id` | chi ha scritto | `app_user.id` (nessuna chiave) |
| `audit_log.table_name` + `row_id` | quale riga è cambiata | qualunque tabella |
| `audit_log.change_id` | il salvataggio di cui fa parte | `change_seq` (nessuna chiave) |
| `cash_opening.year` + `account` | l'anno e il conto del saldo | gli anni e i conti dei movimenti |
| `reg_record.data`, `reg_view.config`, `reg_table.access`, `reg_field.options` | id di campi, viste, tabelle, webhook | `reg_field.id`, `reg_view.id`, `reg_table.id`, `reg_webhook.id` (anagrafiche.md, §3) |

Conseguenza pratica: rinominare una **categoria** o un'**unità** in Settings aggiorna anche le righe e gli articoli che la usano (lo fa il servizio); una **categoria o unità in uso** non si cancella; un **posto** non cambia codice, quindi si può rinominare senza toccare i movimenti.

## 8. Cosa fa rispettare il database da solo

Oltre alle chiavi esterne, il database dice no a:

| Regola | Tabella |
| --- | --- |
| un fondo del team per stagione; il fondo del team è semplice; uno sponsor ha un'aliquota; solo uno sponsor di tipo `fund` può essere senza limite (`unlimited`) | `fund` |
| un contratto per fondo e fase; importo non negativo | `fund_contract` |
| una riga di cifre per voce e fase; quantità e costo non negativi; il prezzo scritto con IVA non è negativo e allora il netto salvato è 0 (un solo prezzo) | `line_figures` |
| un fondo una volta sola per riga di cifre, e una sola posizione | `line_fund` |
| importo non negativo; un'entrata riceve al più un inflow | `team_inflow` |
| importo mai zero; la spunta Sponsorship solo sulle entrate | `cash_entry` |
| importo sopra zero; una voce una volta sola per uscita | `cash_entry_line` |
| un saldo iniziale per anno e conto | `cash_opening` |
| quantità sopra zero (tranne il conteggio); prezzi solo su arrivi e produzioni; destinazione solo nei trasferimenti | `stock_movement` |
| un componente non contiene se stesso; quantità sopra zero | `component_part` |
| uno solo fra numero, testo e sì/no | `item_param_value` |
| nomi unici senza badare alle maiuscole (fornitori, articoli, categorie, unità, Voci, metodi, utenti…) | molte |
| una sola riga | `setting` |
| azione di storico solo `insert`, `update` o `delete` | `audit_log` |

## 9. Cosa è nello storico

I trigger `audit_row()` scrivono in `audit_log` ogni inserimento, modifica e cancellazione di **53 tabelle su 60** (contate sul database di sviluppo il 1 dicembre 2026): tutto ciò che cambia soldi, budget, registro, liste, utenti, inventario e anagrafiche. **Non** ci sono: `audit_log` stessa, `area` (le aree non cambiano), i file binari `item_image`, `item_datasheet_file` e `reg_file` (la descrizione della scheda dati sì, `item_datasheet`; gli id dei file di un record sono nel suo `data`), `reg_webhook_log` (un registro delle chiamate) e `app_secret` (un segreto non va in una pagina). Le righe delle anagrafiche, dei token e di `role_sync` la pagina History le mostra solo agli admin (anagrafiche.md, §7.1).

## 10. Tipi enumerati

| Tipo | Valori |
| --- | --- |
| `phase` | `estimate`, `actual` |
| `sponsor_type` | `none`, `total` |
| `fund_kind` | `team`, `external` |
| `fund_type` | `fund`, `gift`, `gift_vat` |
| `user_role` | `admin`, `pm` (nel sito «User»), `viewer` |
| `movement_kind` | `receipt`, `use`, `transfer`, `adjustment`, `disposal`, `build` |
| `item_origin` | `bought`, `made` |
| `param_kind` | `number`, `list`, `text`, `yesno` |

Un valore di un enum **non si toglie** con una migrazione semplice: si ricrea il tipo (come ha fatto `0019` per `treasurer` e `0021` per `sp`).

## 11. Unità dei numeri

Soldi in `numeric(14,2)` nel database e in **centesimi interi** nel codice; quantità `numeric(14,3)` (millesimi nel codice); costi unitari `numeric(14,4)` (decimillesimi di euro nel codice); aliquote `numeric(5,2)` in percento. Le date sono `date` e nel codice stringhe `YYYY-MM-DD`. Mai virgola mobile.
- Migrazione `0038_inventory_item_brand_model.sql`: `inventory_item.brand` e `model`; l'unicità passa dal solo nome (`inventory_item_name_uq`) al trio nome, marca e modello (`inventory_item_identity_uq`, senza maiuscole, vuoto = niente); gli articoli già presenti prendono `TBD` come marca e modello ([inventario.md](inventario.md), §22).
- Migrazione `0039_app_module.sql`: la tabella `app_module` (`id`, `key` unica, `enabled`): **una riga solo per un modulo spento o riacceso**, nessuna riga = acceso ([moduli.md](moduli.md)). Ha il trigger dello storico.
- Migrazione `0053_works.sql`: `category.on_shelf` (vero per tutte), la tabella `line_item` del ponte inventario×budget (l'articolo su cui è fatta una lavorazione: `line_id` unico, cascata da tutti e due i lati, trigger dello storico) e la categoria **Lavorazioni**, in fondo, con `on_shelf` falso (se il nome c'è già le toglie solo la spunta). [inventario.md](inventario.md), §25.
