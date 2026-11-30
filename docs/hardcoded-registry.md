# Registro degli hardcode

Regola 4 di `CLAUDE.md`: ciò che è hardcoded perché andrà implementato in futuro vive **nel corpo della funzione-API che lo servirà**, marcato con `// HARDCODED: …`, e ha una riga qui. Quando lo si implementa davvero, si cambia solo il corpo della funzione e si toglie la riga.

Verifica rapida che il registro sia completo: `grep -rn "HARDCODED" apps packages` deve trovare gli stessi punti elencati qui.

## Hardcode

| # | Cosa | Funzione (modulo) ↔ endpoint | Valore oggi | Diventerà |
| --- | --- | --- | --- | --- |
| 3 | Regole delle scadenze IVA | `getVatRules` (budget, `modules/budget/lookups.service.ts`) ↔ `GET /api/budget/lookups/vat-rules` | trimestre → 16/05, 20/08, 16/11, 16/02 dell'anno dopo; weekend → lunedì; nessuna festività né proroga | **spariranno** quando l'IVA delle righe si pagherà alla data di pagamento ([sponsor-e-fondi.md](sponsor-e-fondi.md)); oggi le usano solo le righe del budget |
| 4 | Orizzonte del report IVA per area | `vatReportHorizon` dentro `getSettings` (budget, `lookups.service.ts`) ↔ `GET /api/budget/lookups/settings` | dal 3° trimestre del primo anno della stagione mostrata al 4° del secondo (2026-27: dal 3° 2026 al 4° 2027); si allarga da solo intorno alle date | sparirà con la stessa modifica (il report diventerà per mese di pagamento) |
| 5 | Giorni di una stagione: dal 1° settembre al 31 agosto, nome «2026-2027» | `seasonDates` (seasons) ↔ `POST /api/seasons` | settembre – agosto | un'impostazione di Settings, se la squadra cambia il suo anno ([stagioni-anni-fiscali-e-macchine.md](stagioni-anni-fiscali-e-macchine.md)) |
| 6 | Fuso orario della squadra, per sapere che giorno è «oggi» | `today` (core) ↔ un'impostazione della pagina Settings | `Europe/Rome` | un'impostazione di Settings, se una squadra non sta in Italia ([controllo-bug-e-prestazioni.md](controllo-bug-e-prestazioni.md), P2) |
| 7 | Aliquota IVA che certi tipi di sponsor non scelgono: merce senza IVA **0%**, merce con controfattura **11%** | `getFixedSponsorRates` (budget, `lookups.service.ts`) ↔ `GET /api/budget/lookups/sponsor-rates` | `gift` 0, `gift_vat` 11 | un valore della pagina Settings (oggi l'11% degli inflow è un'impostazione a parte, `inflowVatRate`) |
| 8 | Aliquota IVA di partenza di una riga il cui prezzo è scritto **con** l'IVA e che non ne ha ancora una scelta: **22%** | `getDefaultVatRate` (budget, `lookups.service.ts`) ↔ `GET /api/lookups/default-vat-rate` (futuro) | 22 | un valore della pagina Settings, scelto fra le aliquote dell'elenco |
| 9 | Le righe del rendiconto (FINANCIAL STATEMENT): ordine, etichette, quali righe sommano quali, difetti del foglio compresi (tolti il 17/11/2026: Paypal ovunque, 4.4 e PRODUTTIVE MARGINALI nelle somme) | `getStatementLayout` (tesoreria, `statement.service.ts`) ↔ `GET /api/lookups/statement-layout` (futuro) | le 70 righe del foglio «voci di ricavocosto», con i suoi numeri di riga | un elenco della pagina Settings, tenuto dall'admin ([registro-di-cassa.md](registro-di-cassa.md), §5.5) |
| 11 | Il server delle mappe della vista mappa delle anagrafiche | `tileAddress` (registry, `tiles.service.ts`) ↔ `GET /api/registry/tiles/:z/:x/:y.png` | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` | un'impostazione del registro (Settings › Registry), per un server di mattonelle del team ([anagrafiche.md](anagrafiche.md), §12) |
| 10 | La categoria del budget delle righe dell'area derivata ADMINISTRATION (le spese fuori budget calcolate dal registro): **«Administration»** | `getDerivedAreaCategory` (budget, `lookups.service.ts`) ↔ `GET /api/lookups/derived-area-category` (futuro) | «Administration» | un valore della pagina Settings, scelto fra le categorie ([spese-fuori-budget.md](spese-fuori-budget.md)) |
| 13 | Come si apre un'azione di una riga: sotto la riga, dialogo, pannello laterale o popover | `rowActionMode` (`apps/web/src/core/rowAction.ts`) ↔ un'impostazione del sito o della persona | «sotto la riga» (`under`), se il browser non ha una scelta salvata (`erp.rowActionMode`, scelta in Settings › App › Appearance) | un'impostazione salvata nel database, per sito o per persona ([stile-interfaccia.md](stile-interfaccia.md), punto 31) |
| 14 | Per quanto tempo il sito tiene ciò che è scritto in un modulo non salvato: **24 ore** | `draftRules` (`apps/web/src/core/drafts.ts`) ↔ un'impostazione del sito | 24 ore, nel browser di chi scrive (localStorage, chiave per utente; si cancella all'uscita) | un valore della pagina Settings; le bozze potrebbero stare anche sul server, per ritrovarle da un altro dispositivo ([stile-interfaccia.md](stile-interfaccia.md), punto 33) |
| 17 | Le colonne della **vista compatta** del budget e il loro ordine: ITEM, BRAND, MODEL, QTY e OUTFLOW di EXPECTED, QTY e OUTFLOW di ACTUAL, STATE | `compactColumnIds` (`apps/web/src/modules/budget/compactColumns.tsx`) ↔ un'impostazione del sito o della persona | queste otto, per tutti | una scelta configurabile ([todo.md](todo.md)); cambia solo il corpo della funzione |
| 18 | Quanto indietro e quanto grande un salvataggio che Ctrl+Z annulla: **24 ore**, al massimo **5.000** righe dello storico | `undoLimits` (`apps/api/src/platform/changes/changes.service.ts`) ↔ `POST /api/changes/undo` | 24 ore, 5.000 righe | un'impostazione di Settings › App ([accesso-e-storico.md](accesso-e-storico.md), §8.5) |
| 19 | Quanti salvataggi di una pagina Ctrl+Z ricorda nel sito e per quanto: **100**, per **un giorno** | `undoRules` (`apps/web/src/core/undo.ts`) | 100 per pagina, 24 ore | un'impostazione del sito ([accesso-e-storico.md](accesso-e-storico.md), §8.6) |

### Implementato (30 novembre 2026): la pagina iniziale

Era la riga 16 (`homeOf`: la prima pagina del primo modulo acceso, nell'ordine budget → inventario → tesoreria → anagrafiche). Ora la pagina iniziale è **HOME** e non ha un ordine di moduli scritto a mano: ogni modulo e ponte porta le sue parti nel manifesto (`home`), e ognuno vede le proprie ([stile-interfaccia.md](stile-interfaccia.md), «Il budget compatto, la stagione e la home»).

### Implementati (27 novembre 2026): i moduli che si spengono e chi è acceso

Erano le righe 12 e 15 (fase G, passo G8, tappa 1; [moduli-architettura.md](moduli-architettura.md), «G8»).
- **Riga 12, i moduli dell'ERP che si possono spegnere** (`listModuleDefs`, prima solo `registry`): ora ogni modulo si presenta nel suo contratto (`moduleInfo`: chiave, nome, descrizione, posto) e ogni ponte dice di quali moduli ha bisogno (`bridgeInfo`). `listModuleDefs` legge quelle dichiarazioni: budget, tesoreria, inventario, anagrafiche.
- **Riga 15, chi è acceso nella richiesta** (`currentActive`, prima sempre «tutti»): ora il cancello degli indirizzi legge gli interruttori una volta all'inizio di ogni richiesta e `currentActive()` restituisce chi è acceso per tutta la richiesta (fuori da una richiesta: tutti).

### Implementato (6 novembre 2026): la stagione corrente

Era la riga 5 («Stagione corrente», `getCurrentSeason`, fissa su 2026-2027). Ora la stagione si sceglie nel menù e arriva all'API in un header; senza scelta vale la stagione di oggi. È cambiato solo il corpo di `getCurrentSeason`. Le stagioni stanno nella tabella `season`, gestita da Settings › Seasons and cars ([stagioni-anni-fiscali-e-macchine.md](stagioni-anni-fiscali-e-macchine.md)). Al suo posto la riga 5 è ora la regola dei giorni di una stagione.

### Implementati (26 ottobre 2026)

Erano le righe 1, 2, 4, 6, 7 e 8: ora stanno nel database e li cambia l'admin dalla pagina **Settings** ([impostazioni.md](impostazioni.md)). Le funzioni sono le stesse, è cambiato solo il loro corpo.

| Cosa | Funzione | Tabella |
| --- | --- | --- |
| Categorie (e il loro ordine) | `listCategories` | `category` |
| Aliquote IVA | `listVatRates` | `vat_rate` |
| Impostazioni di calcolo: soglia di TOTAL, IVA sugli inflow, IVA con sponsor totale (Q1), confronti con BANK (Q2) | `getSettings` | `setting` |
| Posti (stanza, scaffale, ripiano) | `listLocations` | `location` |
| Unità di misura | `listUnits` | `unit` |
| Campi facoltativi per categoria | `getCategoryFields` | `category_field` |

I valori con cui partono sono quelli del vecchio foglio (`LOOKUP_DEFAULTS` in `apps/api/src/platform/lookups/defaults.ts`, gli stessi della migrazione `0010`): li usano i test e la riconciliazione col foglio.

L'arrotondamento (Q7) non è un'impostazione: il motore lavora in interi e arrotonda l'IVA al centesimo riga per riga (`roundDiv` in `packages/calc/src/money.ts`). Cambiarlo vuol dire cambiare quella funzione.

Le righe «utente corrente» e «permessi di scrittura» non ci sono più: sono **implementate** (login Google, JWT, ruoli per area: [accesso-e-storico.md](accesso-e-storico.md)).

## Elementi temporanei dello sviluppo

Non sono hardcode di funzioni-API, ma esistono solo in sviluppo e vanno tolti o spenti in produzione.

| Cosa | Dove | Come si spegne |
| --- | --- | --- |
| Accesso «Sign in as developer» | `GET /api/auth/dev-login` (auth), attivo solo se `DEV_LOGIN_EMAIL` è impostata | togli la variabile; **in produzione il server non parte** se c'è |
| `JWT_SECRET` e password del database di esempio (proprietario ed `erp_app`) | `.env.example` | in produzione si usano valori lunghi e casuali; l'API in produzione rifiuta di partire come superutente |

## Predisposizioni vuote

Funzioni che esistono già ma oggi fanno il minimo; non sono hardcode, ma sono il punto dove si innesta la funzionalità.

| Funzione | Oggi | Poi |
| --- | --- | --- |
| `runWrite(actor, fn)` (core) | apre la transazione e dice al database chi scrive (per lo storico, scritto dai trigger) | rigenera le tabelle `calc_*` nella stessa transazione |
| Aree | solo da seed | creazione di un'area (nel runbook) |

## Come si aggiunge una riga

Nuovo hardcode → funzione di servizio con la sua route → valore nel corpo, con `// HARDCODED: <cosa sarà>` → riga in questa tabella (cosa, funzione ↔ endpoint, valore, cosa diventerà).
