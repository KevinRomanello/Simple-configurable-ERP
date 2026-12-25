# Come funziona, passo per passo

Questo documento mette insieme i pezzi descritti in [tecnologie.md](tecnologie.md) e segue ciò che succede davvero: aprendo una pagina, modificando una cella, e seguendo un singolo importo dal database allo schermo. Alla fine c'è una tabella "voglio cambiare X, dove metto le mani".

## 1. La mappa

```mermaid
flowchart LR
  subgraph B[Browser]
    UI[React + AG Grid<br/>schermate]
  end
  subgraph D[Docker]
    VITE[Vite :5173<br/>serve il sito, inoltra /api]
    API[Fastify :3000<br/>route → servizio]
    CALC[calc<br/>funzioni pure]
    DB[(PostgreSQL :5432)]
  end
  UI -->|"fetch /api/..."| VITE
  VITE -->|proxy| API
  API -->|Drizzle / SQL| DB
  API -->|snapshot| CALC
  CALC -->|risultati JSON| API
```

Tre regole tengono in piedi tutto:

1. **I dati inseriti si salvano, i risultati si ricalcolano.** Nel database ci sono solo ciò che le persone digitano (quantità, costo unitario, fondo, date…). Netto, IVA, outflow, subtotali, saldi, Gantt, totali **non sono mai salvati**: si ricalcolano a ogni richiesta. Non possono quindi essere "vecchi" né incoerenti.
2. **Un solo posto per i conti.** Tutte le regole stanno in `packages/calc`. Il sito non calcola niente; le analisi di domani useranno lo stesso codice.
3. **Il database ha l'ultima parola.** Le regole che si possono far rispettare al database (non negativo, nome unico, riferimenti validi) sono vincoli del database, non solo controlli nel codice.

## 2. Percorso A: aprire la pagina di un'area

Scrivi `http://localhost:5173/budget/hw` e premi invio.

| # | Dove | Cosa succede |
| --- | --- | --- |
| 1 | Browser → Vite | Vite risponde con `index.html` e i moduli JavaScript del sito (per ogni indirizzo, perché le "pagine" sono nel browser) |
| 2 | React (`App.tsx`) | si monta l'albero: `QueryClientProvider` (cache), `NoticeProvider` (avvisi), `BrowserRouter` (indirizzi, presi dai manifesti dei moduli: `manifests.ts`). Il router vede `budget/:code` con `code = "hw"` e mostra `Shell` (menu) con dentro `AreaPage` |
| 3 | `AreaPage` | lancia otto `useQuery`: la scheda dell'area e le liste per le tendine (categorie, priorità, aliquote IVA, fondi per fase e in tutto, fornitori); il menu e la tabella dell'IVA ne lanciano altre due |
| 4 | `modules/budget/api.ts` → `core/api.ts` | ogni query chiama una funzione dell'`api.ts` del suo proprietario, che passa da `request()` del core: una `fetch("/api/…")` |
| 5 | Vite → Fastify | il proxy inoltra a `http://api:3000/api/…` (dentro Docker) |
| 6 | Fastify | trova la rotta `GET /api/budget/areas/:code/sheet` e chiama `getAreaSheet("hw")` |
| 7 | `loadSnapshot()` | apre **una transazione di sola lettura** e legge nove tabelle (aree, progetti, voci, cifre, fondi, contratti, ingressi, fornitori, BANK), più le impostazioni da `loadLookups()`. Ne esce lo **snapshot**: un unico oggetto con tutto, in interi |
| 8 | `calc.areaSheet()` | `computeLines` calcola ogni voce (importi, IVA a carico del team, scadenza), poi somma per progetto e per area |
| 9 | Fastify → React | la risposta è JSON; React Query la mette in cache con chiave `["sheet","hw"]` |
| 10 | `AreaPage` | disegna i totali e, per ogni progetto, un `AgGridReact` con le voci e la riga dei subtotali fissata in fondo; sotto, la tabella dell'IVA da pagare |

**La vista compatta (30 novembre 2026).** Su computer e tablet un'area si apre in **Compact**: una riga per voce con nome, marca, modello, quantità e OUTFLOW di EXPECTED e di ACTUAL e lo stato; un clic sulla riga apre tutto il resto, EXPECTED accanto ad ACTUAL, e lo si cambia lì (è il modulo che si usa sul telefono: `EditLine` in `modules/budget/LineDetail.tsx`). **All columns** è la griglia di sempre, per scrivere molte celle di fila. La scelta resta nel browser (`erp.budget-view`).

**Chiudere un progetto e l'ordine (16 novembre 2026).** Con molte righe, ogni progetto ha una freccetta nell'intestazione che lo **chiude**: resta la sola intestazione, che ha sempre i due OUTFLOW del subtotale, previsto e consuntivo (dal 28 novembre 2026; prima restavano anche le colonne e la riga del subtotale). «Add item» sta nell'intestazione: su un progetto chiuso lo apre e apre il modulo. Di partenza è tutto aperto. Per cambiare l'ordine si **trascina il progetto** per la sua **maniglia** (le sei puntine a sinistra del titolo; vale col mouse e col dito): mentre lo tieni in mano tutti i progetti si ripiegano alla sola intestazione, così stanno tutti sullo schermo, una linea gialla mostra dove cadrà e quando lasci l'ordine si salva (senza linea il rilascio non cambia niente). Un clic sulla maniglia non fa niente; con la maniglia selezionata da tastiera, le frecce su e giù spostano il progetto di un posto. In cima alla pagina ci sono **Close all**, **Open all** e, se l'ordine è stato cambiato, **Original order**. Tutto questo è **solo di chi guarda e solo di quel browser**: si salva nel `localStorage` (`erp.closedProjects.<codice area>` e `erp.projectOrder.<codice area>`, liste di id), non tocca il server né gli altri, vale anche in sola lettura e per ogni area è separato. L'ordine tuo = quello salvato, poi i progetti nuovi in fondo nell'ordine del budget (`orderProjects` in `modules/budget/projectView.ts`, `moveNear` e `dropTarget` in `core/dragOrder.ts`, comuni a ogni lista da trascinare; gli hook sono `modules/budget/useProjectView.ts` per le liste salvate e `core/useDragOrder.ts` per il trascinamento). TOTAL, il Gantt e le altre pagine restano nell'ordine del budget. In un progetto chiuso la griglia **tiene tutte le righe** (solo l'area delle righe è nascosta con il CSS `.project-closed`), quindi il download le ha comunque.

**Cosa dice ogni colonna, e GRAND TOTAL (17 novembre 2026).** Passando il mouse sull'**intestazione** di una colonna della griglia compare un popup che la spiega (i testi sono in `apps/web/src/modules/budget/columnHelp.ts`, scritti dalla guida al budget del team: [stile-interfaccia.md](stile-interfaccia.md), punto 19). Nelle pagine del budget la colonna **GRAND TOTAL non c'è più**, né nella griglia (EXPECTED e ACTUAL) né nella tabella «Area total» né nelle schede del telefono: era uguale a OUTFLOW in quasi tutte le righe, e il lordo si legge da NET COST + VAT. Resta **OUTFLOW**, che è ciò che esce dal registro di cassa: il costo con l'IVA meno ciò che uno sponsor dà gratis. Dove uno sponsor regala qualcosa lo dice il suggerimento della cella OUTFLOW («1.000,00 € with VAT - 400,00 € given for free by the sponsor») e, sul telefono, la riga «sponsor». Dal **7 dicembre 2026** il «GRAND TOTAL COST» non c'è più **da nessuna parte** (richiesta dell'utente): né in TOTAL, YEAR e CAR (colonne e barre del grafico) né nelle analisi (CASH FROM e BOUGHT FROM, con il grafico «Cost & Outflow» che senza il costo diceva solo l'outflow, tolto), e in YEAR TOTAL le righe senza data d'acquisto si sommano per outflow. Differisce dall'outflow solo dove uno sponsor regala qualcosa: lì resta in CASH FROM (il valore della merce) e nel suggerimento della cella OUTFLOW. Il motore di calcolo e l'API continuano a calcolare il lordo (`grossCents`).

**Marca e modello (17 novembre 2026).** Per sapere che tipo di item è stato comprato, ogni voce ha due campi, **BRAND** e **MODEL** (testo libero, fino a 200 caratteri, spazi ai lati tolti; vuoto = niente), colonne della griglia subito dopo ITEM (si scrivono nella cella, si ordinano, vanno nel Download e hanno il loro popup). Il modulo **Add item** ha le due caselle accanto al nome; sul telefono la scheda li mostra in grigio sotto il nome e il modulo di modifica li ha. Il server li salva nella voce (`budget_line.brand` e `model`) e li dà nella risposta del budget (`brand`, `model` di `CalcLine`): non entrano in nessun calcolo. **Nell'inventario** sono campi dell'articolo e passano dalla voce all'arrivo ([inventario.md](inventario.md), §22). **Obbligatori solo come promemoria (20 novembre 2026):** una voce che non ha la marca o il modello (o nessuno dei due) ha nella colonna di stato a sinistra un'icona a etichetta arancione, e il popup al passaggio del mouse dice quale manca («BRAND and MODEL are missing…», «MODEL is missing…»); sul telefono la scheda ha la stessa frase in arancione. **Non blocca niente**: Add item, la griglia e l'API accettano ancora una voce senza (richiesta: «flag e basta»). Il controllo vale per ogni voce del budget, anche solo prevista in EXPECTED, tranne quelle di una categoria che non va sullo scaffale (le lavorazioni: [inventario.md](inventario.md), §25); l'area ADMINISTRATION non ha pagina nel budget, quindi non ne è toccata. Per ora li mostra solo il budget; TO PAY, PENDING, CATEGORY ANALYSES e i pagamenti del registro elencano ancora le voci per il solo nome.

La transazione di sola lettura del punto 7 serve a una cosa precisa: se mentre leggiamo qualcuno salva una modifica, le nove letture non possono vedere metà del vecchio e metà del nuovo.

## 3. Percorso B: modificare una cella

Clicchi la cella *Priority* di una voce e scegli "High".

| # | Dove | Cosa succede |
| --- | --- | --- |
| 1 | AG Grid | si apre la tendina; scegli "High" |
| 2 | `valueSetter` (`areaColumns.tsx`) | **non scrive nella riga**: chiama `commit(riga, { priority: "High" })` e risponde "non ho cambiato niente io" |
| 3 | `commit` (`AreaPage.tsx`) | `act(() => api.updateLine(id, { version, priority }))`: la `version` è quella che la riga aveva quando l'hai caricata |
| 4 | Rete | `PATCH /api/budget/lines/91` con corpo `{"version":1,"priority":"High"}` |
| 5 | Fastify + Zod | `updateLineInput.parse(corpo)`: la versione deve essere un intero positivo, la priorità una delle tre |
| 6 | `updateLine()` | chiede l'utente (`getCurrentUser`: il controllo comune l'aveva già ricavato dal cookie con il JWT e dal database), valida la categoria e apre `runWrite(...)` |
| 7 | `runWrite` | **apre la transazione e dice al database chi sta scrivendo**; il servizio trova la voce e la sua area e chiede `canWrite(utente, area)`: un `viewer`, o un `pm` di un'altra area, ricevono **403** e la transazione si annulla |
| 8 | Il database | esegue `UPDATE budget_line SET priority='High', version = version + 1 WHERE id = 91 AND version = 1` |
| 9a | Se la riga è stata trovata | la versione passa a 2; se la richiesta portava anche cifre (`figures`) vengono salvate nella stessa transazione; la transazione si chiude (commit); risposta 200 |
| 9b | Se **nessuna** riga è stata trovata (qualcuno l'aveva già cambiata: la versione ora è 2) | il servizio lancia `conflict(...)`; la transazione si annulla; il gestore degli errori risponde **409** |
| 10 | `useAction` | in ogni caso, `invalidateQueries()`: tutte le query visibili si riscaricano |
| 11 | Schermo | arrivano le righe nuove, con la nuova priorità (o con ciò che l'altra persona aveva scritto) e i totali ricalcolati. In caso di 409 compare anche un avviso in basso a destra |

Da qui si capiscono tre proprietà del sistema:

- **Niente sovrascritture silenziose.** Il controllo `version` nell'`UPDATE` (blocco ottimistico) garantisce che due persone non si pestino i piedi senza saperlo.
- **Lo schermo non può mentire.** Dopo ogni scrittura si ricarica dal server: se è stata rifiutata, la cella torna al valore vero.
- **Le scritture sono tutto-o-niente.** La voce, le sue cifre e (domani) la riga dello storico stanno nella stessa transazione.

Le altre scritture (progetti, voci, contratti, fornitori, ingressi, BANK) seguono lo stesso schema: rotta sottile → Zod → servizio → `runWrite` → vincoli del database come ultima difesa.

**E poi Ctrl+Z** (fase F, 30 novembre 2026; i dettagli in [accesso-e-storico.md](accesso-e-storico.md), §8.4–8.6). Lo stesso salvataggio, visto per poterlo annullare:

| # | Dove | Cosa succede |
| --- | --- | --- |
| 7bis | `runWrite` | insieme a chi scrive, prende un **numero di salvataggio** dalla sequenza `change_seq` e lo dice al database; il trigger lo scrive su ogni riga dello storico della transazione (la voce, le sue cifre, i suoi fondi) |
| 9bis | La risposta | porta `X-Change-Ids: 57` (solo se la transazione ha cambiato qualcosa) |
| 10bis | `request()` (`core/api.ts`) | mette il 57 nella pila «da annullare» della pagina in cui sei (`core/undo.ts`, in `sessionStorage`: una per scheda) |
| 12 | Premi Ctrl+Z fuori da una casella | `useUndoKeys` (montato dalla Shell) prende l'ultimo numero della pagina e chiama `POST /api/changes/undo { ids: [57] }` |
| 13 | `undoChanges()` (`platform/changes/`) | legge dallo storico le righe del 57; il proprietario di ogni tabella (qui il budget, con `undoRules` nel suo contratto) controlla che oggi tu possa ancora cambiare quell'area e che la stagione sia aperta; se qualcuno ha cambiato la voce dopo → 409; altrimenti rimette le righe com'erano, al contrario, con le chiavi esterne controllate al commit, e `version` sale di uno |
| 14 | La risposta | il numero dell'annullamento (58, va nella pila «da rifare») e le frasi: «Undone: "Brake pads": priority High → Medium» |
| 15 | Schermo | come dopo ogni scrittura, tutto si ricarica; un modulo aperto sulla voce e non toccato mostra i valori nuovi, uno già toccato avvisa «changed after you started writing» |

Ctrl+Shift+Z rifà: annulla il 58, con lo stesso percorso.

### Copiare EXPECTED in ACTUAL (1 dicembre 2026)

Chi ha compilato molte righe in EXPECTED non le riscrive in ACTUAL: un clic copia **tutto in un colpo** (quantità, prezzo, senza o con IVA come era scritto, IVA, CASH FROM anche con più fondi e nel loro ordine, BOUGHT FROM, data d'acquisto), senza altre domande.

- **Dove**: il pulsante con i due fogli su ogni riga (in Compact accanto allo stato, in All columns accanto al cestino) e **«Copy to ACTUAL (n)»** nella testata del progetto, che copia tutte le righe ancora da comprare. Sul telefono c'è quello del progetto.
- **Quali righe**: quelle con una quantità in EXPECTED e **né quantità né prezzo in ACTUAL** (la stessa regola nel server, `copyToActual`, e nel sito, `canCopyToActual`). Una riga già comprata non si tocca mai; e se in ACTUAL c'è già un fornitore, una data, un'IVA o un fondo, restano quelli.
- **La data di arrivo non si copia**: in ACTUAL viene da PENDING.
- **La riga copiata è comprata**: entra in PENDING, in TO PAY e nei conti ACTUAL, come se fosse stata scritta a mano.
- `POST /api/budget/lines/copy-to-actual { lineIds }` (chi può cambiare le aree di tutte le righe, stagione aperta; altrimenti non copia niente) risponde `{ copied }`. È **una modifica sola**: un Ctrl+Z la annulla tutta. Ogni riga copiata sale di versione.

## 4. Percorso C: la vita di un importo

Prendiamo una voce: **10 pezzi a 100,00 € l'uno**, sponsor "nessuno", IVA 22%, pagata dal **Team's fund**, acquistata il **20/11/2026**.

**Nel database** (stringhe esatte, non numeri a virgola mobile):

| Colonna | Valore |
| --- | --- |
| `quantity` | `10.000` |
| `unit_net_cost` | `100.0000` |
| `sponsor_type` | `none` |
| `vat_rate` | `22.00` |
| `line_fund` | una riga con l'id del Team's fund (posizione 1) |
| `purchase_date` | `2026-11-20` |

**Nello snapshot** (interi: nessun decimale in tutto il motore):

| Campo | Valore | Unità |
| --- | --- | --- |
| `quantityMilli` | 10 000 | millesimi |
| `unitCostE4` | 1 000 000 | decimillesimi di euro |
| `vatRate` | 22 | percento |

**Nel motore** (`lineAmounts`, poi `computeLines`):

| Passo | Conto | Risultato |
| --- | --- | --- |
| netto | 10 000 × 1 000 000 ÷ 100 000 | **100 000** centesimi = 1.000,00 € |
| IVA | 100 000 × 22% (arrotondata al centesimo) | **22 000** = 220,00 € |
| lordo | netto + IVA | 122 000 = 1.220,00 € |
| sponsor | tipo "nessuno" | 0 |
| outflow | lordo − sponsor | **122 000** = 1.220,00 € |
| chi paga l'IVA | il fondo è del team | `teamVatCents = 22 000` |
| scadenza IVA | 20/11/2026 è nel 4° trimestre → 16 febbraio dell'anno dopo; è un martedì | `vatDueDate = 2027-02-16` |

**Nelle viste**:

- *Area*: la riga mostra netto 1.000,00 €, IVA 220,00 €, outflow 1.220,00 €. L'IVA che il team paga (220,00 €, scadenza 16/02/27) non è più una colonna della griglia: si vede nel report **VAT OUTFLOW / PROJECT** in fondo alla pagina, nel Gantt e in CASH FLOW.
- *Gantt*: due movimenti di cassa. A **novembre 2026** escono 1.000,00 € (l'IVA non esce ora); a **febbraio 2027** escono 220,00 € (l'IVA alla sua scadenza).
- *Tabella "Team's fund"*: quei due movimenti entrano come uscite del team, e il saldo mensile parte dal BANK.
- *CASH FLOW*: se la data dell'acquisto è successiva alla data BANK, il "Left value" scende di 1.220,00 €.

**Sullo schermo**: `money(122000)` → `1.220,00 €`. Il formato è solo presentazione, in `core/format.ts`.

Perché interi: `0,1 + 0,2` in JavaScript fa `0,30000000000000004`. Con migliaia di righe e IVA da arrotondare, gli errori da decimali binari si sommano e i totali non tornano al centesimo. Con interi non c'è errore. Il **solo** punto in cui si arrotonda è `roundDiv` in `packages/calc/src/money.ts` (l'IVA, al centesimo, riga per riga): se il tesoriere decide altrimenti (domanda Q7) si cambia lì.

## 5. Il modello dei dati

```mermaid
erDiagram
  season ||--o{ project : contiene
  area ||--o{ project : raggruppa
  project ||--o{ budget_line : ha
  budget_line ||--o{ line_figures : "una per fase"
  fund ||--o{ line_fund : "paga"
  line_figures ||--o{ line_fund : "i fondi di una riga"
  supplier ||--o{ line_figures : "vende"
  season ||--o{ fund : ha
  fund ||--o{ fund_contract : "contratti"
  season ||--o{ team_inflow : "ingressi"
  season ||--o| bank_snapshot : "saldo BANK"
```

- **`budget_line`** è la voce (nome, **marca e modello** facoltativi, categoria, priorità, nota, `version`). Le **cifre** stanno in `line_figures`, **una riga per fase** (`estimate` e `actual`): è il modo di non avere le colonne duplicate del foglio. Una fase senza riga vale "tutto zero".
- **`fund`** unisce due cose del foglio: l'elenco dei fondi e il "Team's fund". Un fondo esterno è uno **sponsor**: ha aliquota (0% se non paga IVA), gruppo e tipo, e decide da solo IVA e copertura delle righe che paga ([sponsor-e-fondi.md](sponsor-e-fondi.md)). I fondi di una riga stanno in **`line_fund`**, in ordine.
- **`fund_contract`** sono le righe delle tabelle CASH FROM; **`team_inflow`** quelle di CASH FLOW; **`bank_snapshot`** il riquadro BANK (un importo a una data).
- **`project.owner_name`** è la persona scritta nella riga gialla del foglio.

## 6. Dove stanno gli "hardcode" e perché (regola 4)

Alcune cose erano fisse *per un po'* ma dovevano diventare impostazioni. Invece di scriverle come costanti sparse, **ognuna viveva dentro la funzione che un giorno sarebbe stata l'API di quella cosa**. Il 26 ottobre 2026 è successo per categorie, aliquote, unità, posti e interruttori del calcolo ([impostazioni.md](impostazioni.md)), ed è cambiato **solo il corpo** di quelle funzioni:

```ts
// apps/api/src/modules/budget/lookups.service.ts (fino al passo G6 era in platform/lookups)
export async function getSettings(): Promise<Settings> {
  const [row] = await db.select().from(setting); // prima: un oggetto scritto qui, con // HARDCODED
  return { varianceThreshold: Number(row.varianceThreshold), /* … */ };
}
```

Chi chiamava `getSettings()` (lo snapshot, il calcolo, le pagine) non se n'è accorto. Restano scritti nel codice, con lo stesso schema, le scadenze IVA (`getVatRules`) e i giorni di una stagione (`seasonDates`): sono nel [registro](hardcoded-registry.md). La stagione corrente non lo è più dal 6 novembre 2026: `getCurrentSeason()` legge quella scelta nel menù, e anche lì è cambiato solo il corpo della funzione.

Il valore fa questo viaggio:

1. `getSettings()` → 2. `loadLookups()` lo raccoglie con categorie e regole IVA → 3. entra nello **snapshot** (`snapshot.lookups`) → 4. il motore lo legge (per esempio `cashFlowSummary` usa `bankCompare.summary`).

Il motore non chiama mai l'API (è puro): i valori gli arrivano nello snapshot. Così, per cambiare la risposta alla domanda Q2 del tesoriere basta una scelta nella pagina **Settings**, e il motore non cambia.

## 7. Come sappiamo che i numeri sono giusti

Tre strati, dal più piccolo al più grande:

| Strato | Cosa verifica | Quanto |
| --- | --- | --- |
| **Test del motore** | ogni regola, con esempi fatti a mano (anche quelli di [regole-script-attuale.md](regole-script-attuale.md)) | 99 test, millisecondi |
| **Test dell'API** | il ciclo vero: creare progetti e voci, versione, vincoli, e che le viste cambino di conseguenza, su un database di prova ricreato ogni volta | 43 test |
| **Riconciliazione** (`pnpm reconcile`) | legge il tuo `Budget 26-27.xlsx`, ricalcola tutto col motore e confronta **ogni valore che il foglio aveva salvato** | 1.995 confronti, tutti uguali |

La riconciliazione ha una variante `-- --db`: i dati passano per il database (xlsx → database → snapshot → motore) e si confronta di nuovo. Se coincide anche così, schema, caricamento e lettura non perdono né deformano nulla.

Cosa la riconciliazione **non** copre: i dati reali sono semplici (IVA quasi sempre al 22%, nessun ingresso in CASH FLOW, un BANK a metà ottobre). I rami sugli ingressi e sul confronto con la data BANK sono coperti dai test del motore, non dal foglio.

## 8. Cosa succede quando…

| Situazione | Risultato |
| --- | --- |
| Due persone modificano la stessa voce | la seconda riceve 409 e un avviso; vede i dati aggiornati e rifà la modifica |
| Premi Ctrl+Z dopo che qualcuno ha cambiato la stessa cosa | 409 in rosso: «"…" was changed again afterwards by …: change it by hand»; quel salvataggio esce dalla lista di Ctrl+Z |
| Premi Ctrl+Z su una pagina dove non hai salvato niente | «Nothing to undo on this page» |
| Scrivi `-5` come quantità | l'API risponde 400 (Zod); anche se passasse, il database lo rifiuta (`CHECK quantity >= 0`) |
| Scegli un'aliquota IVA non prevista | 400: `listVatRates()` è l'elenco ammesso |
| Cancelli un fondo che paga delle voci | 409: "This fund pays N budget lines" |
| Il database è spento | `/api/health` risponde 503; le altre richieste 500 con messaggio generico (il dettaglio è nei log) |
| Una voce non ha ancora tipo di sponsor o aliquota | l'IVA vale 0 e compare il triangolo arancione: "incompleta" |
| Aggiungi una voce senza data d'acquisto | non compare nei Gantt (il foglio faceva lo stesso) |

## 9. Voglio cambiare… dove metto le mani

| Voglio… | Tocco |
| --- | --- |
| una categoria in più, un'aliquota IVA, le scadenze IVA | la funzione giusta in `apps/api/src/platform/lookups/lookups.service.ts` (categorie, aliquote) o in `apps/api/src/modules/budget/lookups.service.ts` (scadenze IVA, priorità, interruttori del calcolo) |
| cambiare la risposta a Q1 (IVA con sponsor totale) o Q2 (confronto con BANK) | la pagina **Settings** (tabella `setting`); nel codice `getSettings()` |
| il modo di arrotondare (Q7) | `roundDiv` in `packages/calc/src/money.ts` |
| un colore, un font, una spaziatura | `apps/web/src/theme/tokens.css` (e Figma) |
| una **colonna nuova** su una voce | il file dello schema del proprietario (`db/schema/budget.ts`…) → `pnpm db:generate` → `db:migrate` → Zod in `budget.schema.ts` → `saveFigures`/`updateLine` in `budget.service.ts` → tipo `Figures` in `calc/snapshot.ts` e `loadSnapshot` in `snapshot.ts` → colonna in `areaColumns.tsx` |
| una **vista/analisi nuova** | funzione in `packages/calc/src/` con il suo test → `views.service.ts` + rotta in `views.routes.ts` → funzione nell'`api.ts` del modulo (`apps/web/src/modules/<modulo>/api.ts`) → pagina nella cartella del modulo, con il suo indirizzo e la sua voce del menù nel manifesto del modulo (`modules/<modulo>/index.tsx`) |
| un **endpoint nuovo** | `x.service.ts` + `x.routes.ts`, registrato in `app.ts`, funzione nell'`api.ts` del proprietario nel sito |
| i permessi dei ruoli | `canWrite()` e le funzioni vicine in `platform/auth/auth.service.ts` (+ il test `roles.test.ts`) |
| il login e i token | `platform/auth/` ([accesso-e-storico.md](accesso-e-storico.md)) |
| tracciare un'altra tabella nello storico | una migrazione che aggancia il trigger `audit_row()` (come `0002_audit_triggers.sql`) |
| i dati per le analisi con script | gli endpoint `/api/budget/views/*` restituiscono già JSON pronto per Python |
| l'inventario | un modulo nuovo (`modules/inventory/`) con le sue tabelle, che punta a `budget_line.id` |

## 10. Il glossario foglio ↔ codice

| Nel foglio | Nel codice |
| --- | --- |
| EXPECTED / ESTIMATED | fase `estimate` |
| ACTUAL | fase `actual` |
| i 6 fogli di area (MT + DMT, SW, …) | tabella `area` (6 righe) |
| blocco giallo di un progetto | `project` + `subtotal` calcolato; il nome nella riga gialla = `owner_name` |
| una riga del foglio | `budget_line` + due `line_figures` |
| la tendina "TOTAL SPONSORIZED" (9 voci) | due campi: `sponsor_type` (none/total) e `vat_rate` (0/11/22) |
| CASH FROM (sponsor, tabelle e riepilogo) | `fund` + `fund_contract`; riepilogo = `fundSummary()`; regole degli sponsor = `settleLine()` |
| "Team's fund" | `fund` con `kind = 'team'`, uno per stagione |
| BOUGHT FROM | `supplier` (una lista unica) |
| CASH FLOW (tabelle) e BANK | `team_inflow` e `bank_snapshot` |
| EXPECTED / ACTUAL OUTFLOW | `outflowCents` di una voce in una fase |
| l'IVA che il team paga di tasca sua per una riga e il giorno in cui scade (la scadenza trimestrale dopo la data d'acquisto): prima le colonne VAT TO PAY e VAT DUE, tolte dalla griglia il 23 ottobre 2026; il calcolo resta | `teamVatCents` e `vatDueDate` |
| EXPECTED / ACTUAL GANTT | `gantt(snapshot, fase)` |
| TOTAL | `totals(snapshot)` |
| CASH FROM / BOUGHT FROM ANALYSES | `analysisByFund`, `analysisBySupplier` |
| CATEGORY ANALYSES | `itemsView(snapshot, filtri)` |
| il blocco "ALL ITEMS" + una tabella per categoria | `blocksOf(snapshot)`: `ALL` più le categorie |
| il menu "Update All" | non serve: le viste si ricalcolano da sole a ogni richiesta |

## 11. Limiti attuali, da sapere

- **Login e storico ci sono** ([accesso-e-storico.md](accesso-e-storico.md)), ma l'app va ancora usata solo in locale: mancano HTTPS, backup e deploy ([produzione.md](produzione.md)).
- **Il token di accesso (24 ore) non si revoca da solo**: si disattiva la persona dalla pagina Users (vale dalla richiesta dopo) o si cambia `JWT_SECRET` (disconnette tutti).
- **Dati per stagione**: la stagione si sceglie nel menù e cambia tutto il sito; la si crea e la si blocca da Settings ([stagioni-anni-fiscali-e-macchine.md](stagioni-anni-fiscali-e-macchine.md)). Nel database c'è solo la 2026-2027 finché non se ne crea un'altra.
- **Incolla multi-riga da Sheets** non garantita nella griglia (versione Community).
- **Sette domande aperte** per il tesoriere: il comportamento dello script è replicato com'è e ogni domanda è un'impostazione ([regole-script-attuale.md](regole-script-attuale.md), §15).
- **Layout non disegnato su Figma**: menu, tabelle e grafici usano i token ma vanno rivisti con un designer ([stile-interfaccia.md](stile-interfaccia.md)).
