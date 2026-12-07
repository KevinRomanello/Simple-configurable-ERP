# Sponsor e fondi

**Stato: implementato e provato** (21 ottobre 2026). Nasce dalle risposte del tesoriere del 21 ottobre. Questo documento è la specifica: come si definisce uno sponsor, cosa fa il sito quando lo scegli in una riga del budget, come si pagano più fondi insieme, cosa succede con i soldi che entrano in cassa.

**Cambiato il 21 novembre 2026**: gli sponsor **senza una somma di soldi** (il fondo senza limite e la merce, con e senza IVA) compaiono nei riquadri **EXPECTED e ACTUAL** di CASH FROM con quanto si spende (EXPECTED: quanto ci si aspetta di spendere) con loro, e il **fondo senza limite si può usare anche in EXPECTED** (§10: non è più solo ACTUAL).

**Cambiato il 17 novembre 2026**: c'è un quarto modo di dare, il **fondo senza limite** (§10): niente soldi dietro, si compra e basta, solo in ACTUAL; a fine anno la pagina CASH FROM dice quanto si è speso.

**Cambiato il 27 ottobre 2026 (2)**: uno sponsor che dà **merce** (tipo B o C) è anche un **fornitore** (BOUGHT FROM) con lo stesso nome, e nella riga del budget fondo e fornitore si completano a vicenda (§3bis).

**Cambiato il 27 ottobre 2026**: l'aliquota di uno sponsor che dà **merce con controfattura** (tipo C, «Goods + VAT») è **sempre 11%** e non si sceglie: come per la merce senza IVA (tipo B), che è sempre 0%. Nel form del nuovo sponsor il campo VAT % mostra il valore bloccato; nella tabella SPONSORS la cella è solo testo; l'API ignora qualunque altra aliquota.

**Cambiato il 26 ottobre 2026**: uno sponsor è **sempre virtuale e copre sempre l'IVA** dei suoi acquisti (alla sua aliquota, 0% se non ne ha). Sono spariti «Money goes to» e «Pays VAT». I soldi che entrano nel conto del team non sono sponsor: si inseriscono **solo in CASH FLOW con New inflow**, e ogni inflow paga l'11% di IVA il primo giorno del trimestre successivo (§5).

## 1. L'idea

Uno sponsor è una voce di **CASH FROM**. Nella riga del budget scegli *con cosa paghi* (o pensi di pagare) e il sito fa il resto: quanto copre lo sponsor, che aliquota ha l'IVA, chi la paga, quando scade. Gli sponsor sono delle **scatole nere**: tutte le regole stanno nella loro definizione, nella riga non c'è niente da cliccare in più (le colonne SPONSOR e SPONSOR VALUE non ci sono più nella griglia, perché è già tutto in CASH FROM; quanto lo sponsor regala si legge nel suggerimento di OUTFLOW e nel totale SPONSOR VALUE dell'area).

## 2. Come si definisce uno sponsor

Pagina **CASH FROM**: il bottone giallo **New sponsor** in alto apre il form in un riquadro (nome, parametri e soldi del fondo); sotto, il riquadro **SPONSORS** è la tabella dove si modifica tutto sul posto, **soldi e data compresi**; i riquadri EXPECTED e ACTUAL mostrano solo i risultati (cosa resta di ogni fondo, gli ingressi per mese). Scrivono l'admin e i pm con la spunta «Sponsors», chi tiene gli sponsor (`GET`/`POST`/`PATCH`/`DELETE /api/budget/funds`):

| Campo | Valori | Cosa decide |
| --- | --- | --- |
| Nome | testo, unico senza distinguere le maiuscole | come compare nelle tendine |
| Gives (`type`, `unlimited`) | **Gives a fund** (A) · **Gives a fund, no limit** (D, §10) · **Gives goods, no VAT** (B) · **Gives goods, VAT on the counter-invoice** (C) | come si copre la riga e chi paga l'IVA (§3). Il fondo senza limite è, nel database, un fondo di tipo A con `unlimited` vero |
| VAT % (`vat_rate`) | 0, 11, 22 (le aliquote dell'elenco di Settings) | l'aliquota di *tutti* gli acquisti pagati con quello sponsor, che il fondo copre. **Uno sponsor che non paga IVA si definisce con 0%**: non c'è una casella apposta. **Si sceglie solo per un fondo (A)**: per un regalo senza IVA (B) è sempre **0**, per un regalo con controfattura (C) sempre **11**. Il valore fisso lo dice `GET /api/budget/lookups/sponsor-rates` (`getFixedSponsorRates`), da cui lo leggono sia l'API sia il form; non dipende dall'elenco delle aliquote scelte dall'admin |
| Group (`group_name`) | testo facoltativo | i fondi dello stesso gruppo possono pagare insieme una riga (§4) |
| I soldi (`contracts`) | **un valore e una data per fase**, nelle colonne EXPECTED e ACTUAL della riga dello sponsor (VALUE e ARRIVES) | quanto vale il fondo e quando arriva. Si cambiano sul posto; il valore vuoto toglie i soldi di quella fase, e la data si può mettere solo dopo il valore. Nel form del nuovo sponsor si inseriscono subito (per EXPECTED, ACTUAL o tutte e due: sponsor e soldi si salvano insieme o per niente). Uno sponsor che dà merce (B, C) non ha soldi: non è una somma. Prima i contratti erano righe da aggiungere una a una; la migrazione `0008` ha unito quelle doppie (somma e data più vecchia) |

L'aliquota la decide lo sponsor, non la riga. **Fa eccezione il fondo del team**: lì non c'è nessuno sponsor che la definisce e l'aliquota dipende dal fornitore (nel foglio reale ci sono righe del team allo 0% e al 22%), quindi resta la colonna VAT % da scegliere sulla riga.

## 3. I tre tipi (sponsor virtuali)

Esempio: una voce da 1.000,00 € netti.

| Tipo | Cosa succede | Sponsor | IVA | Outflow | Chi paga l'IVA |
| --- | --- | --- | --- | --- | --- |
| **A. dà un fondo** (22%) | la riga attinge dal fondo, IVA compresa | 0 | 220,00 | 1.220,00 | il **fondo**: copre anche i 220 e il team non paga niente (con 0% non c'è IVA) |
| **B. regalo, niente IVA** | la merce è gratis, la riga è coperta per intero | 1.000,00 | 0 | 0 | nessuno |
| **C. regalo con controfattura** (sempre 11%, pubblicità) | merce gratis, ma il team fattura la pubblicità e paga l'IVA sull'**intero valore** | 1.000,00 | 110,00 | 110,00 | il **team**, sempre |

L'IVA che il team paga di tasca sua è quindi solo quella delle righe pagate con il **fondo del team**, quella dei regali con controfattura (C) e l'11% sugli inflow (§5).

**Nei totali.** La colonna VAT dei **subtotali** dei progetti (la riga gialla in fondo a ogni griglia) e dell'**Area total** conta **solo l'IVA a carico del team**: quella delle righe pagate con il fondo del team e la controfattura della merce di uno sponsor (tipo C). L'IVA che copre un fondo di uno sponsor (tipo A) non c'è: non è un costo del team. Una riga senza ancora un fondo non conta (nessuno la paga ancora). Nell'Area total la colonna si chiama «VAT (TEAM)» e una riga di spiegazione lo dice; sul subtotale lo dice il suggerimento. Sulle **righe** la colonna VAT mostra come prima l'IVA di ogni riga, chiunque la paghi, e **GRAND TOTAL e OUTFLOW** restano il costo con tutta l'IVA (il fondo la consuma): quindi in un totale NET COST + VAT non fa più GRAND TOTAL quando un fondo copre dell'IVA. Nel motore: `teamVatCents` in `PhaseTotals` (`packages/calc/src/budget.ts`), con il suo test.

**Come lo dice la griglia.** Passando il mouse sulla cella **CASH FROM** di una riga pagata con uno sponsor di tipo C compare: «*Nome sponsor*: the counter-invoice (VAT 110,00 €) is paid with the team's money». La controfattura si paga con i soldi del team: nei calcoli era già così (è l'outflow della riga e l'IVA del team nel Gantt e in CASH FLOW); per ora la griglia lo dice solo con questo suggerimento (`fundTip` in `areaColumns.tsx`), senza altri indicatori.

Il tipo C chiude la domanda **Q1** («sponsor totale: IVA sull'intero netto?»): sì, è voluto, e il motore già lo faceva (`vatBaseWhenTotalSponsor = "net"`).

> **Il prezzo con l'IVA** (11 novembre 2026): una riga si può scrivere anche con il prezzo **con** l'IVA ([prezzo-lordo.md](prezzo-lordo.md)). Chi decide l'aliquota resta quello di questo documento: il fondo di uno sponsor impone la sua, il fondo del team usa quella della riga; un fondo di sponsor paga sempre il lordo.

## 3bis. Uno sponsor di merce è anche un fornitore

Chi regala la merce è anche chi la «vende»: per uno sponsor di tipo B o C il fondo (CASH FROM) e il fornitore (BOUGHT FROM) sono la stessa azienda. Il collegamento passa dal **nome**, senza badare alle maiuscole. Vale per i tipi di merce, non per un fondo (A: soldi).

| Quando | Cosa succede |
| --- | --- |
| **crei** uno sponsor di merce (o uno sponsor di soldi diventa di merce) | si aggiunge ai **fornitori**, nella stessa operazione, se non c'è già un fornitore con quel nome (anche in un'altra grafia: ne usa quello) |
| **rinomini** lo sponsor | si rinomina anche il suo fornitore, così le righe già comprate da lui restano collegate; se un altro fornitore ha già il nuovo nome, non si tocca niente |
| **cancelli** lo sponsor | il fornitore resta: può essere su righe già comprate (un fornitore usato non si cancella) |
| in una riga **scegli lo sponsor come fondo** (CASH FROM) di una fase | quella fase ha **anche lo sponsor come fornitore** (BOUGHT FROM), **al posto di quello che c'era** |
| in una riga **scegli come fornitore** (BOUGHT FROM) un fornitore che è anche uno sponsor di merce | quella fase ha **anche lo sponsor come fondo**, al posto di quello che c'era |
| togli il fondo o togli il fornitore | l'altro **non si tocca** |
| scegli fondo e fornitore insieme (la stessa modifica) | restano **come scelti**, senza completare |
| scegli un fondo di soldi, il fondo del team, o un fornitore che non è uno sponsor | nessun collegamento |

Il collegamento è nel server (`withGoodsSponsor` in `budget.service.ts`, `ensureSupplier` e `renameSupplier` in `suppliers.service.ts`), nella stessa transazione della modifica, quindi vale per chiunque scriva (anche un capo area, che può aggiungere fornitori) e il sito mostra il risultato dopo il salvataggio, come per ogni cella. Si applica **a una fase per volta**: EXPECTED e ACTUAL hanno ciascuna il proprio fondo e il proprio fornitore. La migrazione `0013` ha dato un fornitore agli sponsor di merce che c'erano già (nei dati di sviluppo nessuno).

## 4. Più fondi sulla stessa riga

Se un fondo non basta per una riga, **ne scegli un altro** (casella **ALSO FROM** accanto a CASH FROM) e la quota è il resto: non si digita, si calcola. Se anche così non basta se ne aggiunge un terzo, un quarto e così via: la casella resta lì finché la riga non è coperta.

- Il **primo** fondo copre fino a quello che gli resta; il successivo copre quello che avanza, e così via (uno dopo l'altro, fino a 10).
- Il **resto dei fondi si consuma nell'ordine del foglio** (area, progetto, posizione della riga), separatamente per previsto e consuntivo. Una riga più in alto consuma prima: modificarla può cambiare la quota delle righe sotto, anche in altre aree.
- **L'ultimo fondo prende comunque tutto quello che manca**: se non basta va in negativo (rosso, come il foglio) e la riga è segnalata: icona rossa a sinistra con la scritta («the funds are X € short»), cella CASH FROM rossa e cella ALSO FROM evidenziata.
- Ogni fondo mette **la sua aliquota** sulla parte che paga. Esempio: 1.000,00 € netti, A (22%, gruppo `g`, 600,00 € di contratto) e B (11%, gruppo `g`): A paga 600,00 con 132,00 di IVA, B paga 400,00 con 44,00; IVA totale 176,00.
- Il fondo consuma netto + IVA; per sapere quanto netto ci sta dentro si divide quello che gli resta per `1 + aliquota`. Con le sue aliquote, 100,00 € di fondo coprono 81,96 € netti a 22%.

Chi può stare insieme (controllato dal server, `400` con il motivo):

| Regola | Perché |
| --- | --- |
| stesso **gruppo** (non vuoto) per gli sponsor | «alcuni fondi sono accumulabili tra loro» |
| il **fondo del team** mai insieme ad altri fondi | i soldi del team non possono coprire quello che un fondo non basta (scelta del tesoriere, 23 ottobre 2026): se non basta si aggiunge un altro fondo dello stesso gruppo, e se non bastano tutti la riga resta segnalata. Il fondo del team paga una riga solo da solo |
| un **regalo** (B, C) solo da solo | copre già tutto |
| lo stesso fondo due volte, più di 10 fondi | un tetto di sicurezza: la catena continua finché la riga non è coperta |

La tendina di ALSO FROM, con la ricerca, propone solo i fondi dello **stesso gruppo** del primo (mai il fondo del team). La colonna **ALSO FROM non si vede** finché nessuna riga del progetto ne ha bisogno: compare nel progetto (per quella fase) solo quando una sua riga è corta o ha già più di un fondo, e sparisce quando non serve più. Nella riga la casella è modificabile se la riga è corta e c'è ancora un fondo compatibile, oppure se ha già più di un fondo; scegliere vuoto toglie i fondi in più.

## 5. I soldi che entrano nel conto: gli inflow

Fino al 26 ottobre 2026 esisteva anche uno sponsor «in cassa» (`mode = cash`). Non c'è più: **i soldi che entrano nel conto del team sono un inflow di CASH FLOW** (pulsante giallo **New inflow**: lato Expected o Actual, azienda, valore, data). Uno sponsor serve solo a pagare acquisti del budget.

- l'inflow conta in CASH FLOW e nel Gantt, nel mese della sua data;
- su ogni inflow **di sponsorizzazione** (la spunta **Sponsorship**, accesa di base) il team deve **l'11% di IVA** (è fatturata; fissa per legge, la versano le ASD), che si paga **il primo giorno del trimestre successivo** alla data dell'inflow, a trimestri di calendario: un inflow del 9/1/2026 paga il 1/4/2026, uno del 10/12/2026 di 1.000,00 € paga 110,00 € il 1/1/2027, uno dell'1/4 paga l'1/7. Compare nell'IVA del team (CASH FLOW, riga *VAT* del Gantt), non nel report IVA per progetto;
- un inflow **senza data** non ha un giorno in cui pagare: l'IVA non compare finché non lo si data;
- **la casella per escludere l'IVA c'è dal 10/11/2026**: la spunta **Sponsorship** (`team_inflow.sponsorship`, di base vera, quindi i numeri di prima non cambiano). Un inflow non spuntato è denaro normale (una quota associativa): conta in CASH FLOW e nel Gantt ma **non paga l'11%**. Lo stesso vale per le entrate del registro di cassa ([registro-di-cassa.md](registro-di-cassa.md)).

**Cancellare un inflow** (26 novembre 2026): lo stesso sponsor è spesso in tre posti (l'inflow atteso, quello arrivato, il movimento del registro che l'ha ricevuto). Il cestino di CASH FLOW apre un pannello che li elenca tutti e fa scegliere da dove toglierlo, uno solo o insieme (tutto o niente): chi ha la spunta Sponsors cancella gli inflow non ricevuti; quelli ricevuti e i movimenti del registro sono della tesoreria ([registro-di-cassa.md](registro-di-cassa.md), §5.2).

La migrazione `0009_one_kind_of_sponsor.sql` ha trasformato gli sponsor in cassa rimasti in inflow (un inflow per ogni contratto, con la stessa fase, valore e data) e poi ha tolto le colonne `mode` e `pays_vat` e il tipo `fund_mode`: nessun dato perso. Provata su una copia dei dati reali di quel giorno.

## 6. Dove sta il codice

| Cosa | Dove |
| --- | --- |
| le regole di tutto il §3 e §4 | `packages/calc/src/settle.ts` (`settleLine`): puro, in interi; la formula a un'aliquota di `lineAmounts` (`line.ts`) resta per le righe senza fondo |
| consumo dei fondi in ordine di foglio | `computeLines` in `packages/calc/src/lines.ts` |
| inflow e IVA dell'11% sugli inflow | `packages/calc/src/cash.ts` (`bankInflows`, `inflowVat`), con `firstDayOfNextQuarter` in `vat.ts`; usato da `cashflow.ts` e `gantt.ts` |
| saldi e analisi per fondo con le quote | `funds.ts`, `analysis.ts` |
| tabelle | `fund` (con `type`, `vat_rate`, `group_name`, `unlimited`), `fund_contract`, `line_fund` (i fondi di una riga: `figures_id`, `position`, `fund_id`): migrazioni `0006_sponsors.sql` e `0009_one_kind_of_sponsor.sql`, con il trigger dello storico; gli inflow sono `team_inflow` |
| controlli di compatibilità | `saveFunds` in `apps/api/src/modules/budget/budget.service.ts`; la definizione dello sponsor in `funds.service.ts` |
| 11% | `getSettings().inflowVatRate`: si cambia dalla pagina Settings ([impostazioni.md](impostazioni.md)) |
| schermate | `FundsPage.tsx` (bottone New sponsor e suo form, tabella SPONSORS con i soldi, riquadri dei risultati), `areaColumns.tsx` (CASH FROM, ALSO FROM, icona di avviso) |

**API** (tutte con login; scrivono l'admin e i pm con la spunta «Sponsors»):

| Metodo | Percorso | Cosa fa |
| --- | --- | --- |
| `GET` | `/api/budget/funds?phase=` | i fondi, ognuno con i suoi soldi (`contracts.estimate` / `contracts.actual`: valore e data, oppure `null`); con la fase solo quelli che una riga può usare: team, regali, sponsor con soldi nella fase e, in ACTUAL, i fondi senza limite |
| `POST` | `/api/budget/funds` | nuovo sponsor (`name`, `vatRate` obbligatoria tranne per il regalo senza IVA, `unlimited` per un fondo senza limite, il resto facoltativo) e, se si vuole, i suoi `contracts` (`phase`, `amount`, `inflowDate`: massimo uno per fase; solo per chi dà un fondo): tutto o niente |
| `PATCH` | `/api/budget/funds/:id` | cambia qualunque parametro; il risultato è ricontrollato per intero |
| `DELETE` | `/api/budget/funds/:id` | se nessuna riga è pagata da lui; si porta via anche i suoi soldi |
| `PUT` | `/api/budget/funds/:id/contracts/:phase` | `{ amount, inflowDate }`: mette (o sostituisce) i soldi dello sponsor in quella fase; solo per chi dà un fondo. Due richieste insieme non lasciano mai due righe |
| `DELETE` | `/api/budget/funds/:id/contracts/:phase` | toglie i soldi di quella fase |
| `PATCH` | `/api/budget/lines/:id` | `figures.<fase>.fundIds`: l'elenco ordinato dei fondi (`[]` li toglie) |

## 7. Cosa è rimasto di prima

- **Righe senza fondo**: il motore usa la formula di prima con tipo di sponsor e aliquota digitati. Le colonne SPONSOR e SPONSOR VALUE sono state tolte dalla griglia: una riga nuova resta *incompleta* (icona gialla) finché non scegli CASH FROM.
- **Lo sponsor «parziale» non c'è più** (7 dicembre 2026, «era proprio sbagliato»): era lo sconto del foglio vecchio (uno sponsor abbuona una parte del prezzo, che nessuno paga). Uno sconto **si scrive nel prezzo**. Non va confuso con una riga pagata da **più fondi** (§4), dove tutto il prezzo è pagato. La migrazione `0052_no_partial_sponsor.sql` mette nel prezzo lo sconto di ogni riga che ne avesse uno (l'outflow non cambia), toglie la colonna `sponsor_value` e il valore `partial`; l'import del foglio fa la stessa cosa (`unitPriceE4`). L'unica riga così nei dati (una del foglio reale, HW) è stata scritta a 600 € prima della migrazione. La riconciliazione col foglio ora **segnala 31 differenze, tutte di quella riga**: netto, lordo e quota sponsor 400 € più bassi; ogni outflow, saldo, CASH FLOW e Gantt coincide ancora.
- **La casella «paga IVA» non c'è più** (tolta il 26/10/2026): un fondo copre sempre l'IVA, e per non farla pagare si mette 0%. Prima era una sola per sponsor (migrazione `0007`); nei dati del foglio tutti gli sponsor la avevano, quindi i numeri non sono cambiati.
- Le aliquote delle righe già assegnate a uno sponsor si ignorano: vale quella dello sponsor. La migrazione ha dato a ogni sponsor l'aliquota più usata dalle sue righe (22% per tutti, nei dati attuali).

## 8. Decisioni del tesoriere (21 ottobre 2026) e cosa resta aperto

| | Risposta |
| --- | --- |
| Q1 sponsor totale e IVA | **chiusa**: IVA sull'intero valore, a carico del team (tipo C) |
| Q3 scadenze IVA | **confermate** |
| Q4 CASH FROM ↔ CASH FLOW | **chiusa il 28/10/2026: restano separate**. In CASH FLOW ci sono gli **inflow**, i soldi che entrano nella cassa del team (§5); in CASH FROM le sponsorizzazioni, fondi **esterni** che non c'entrano con la cassa del team: un contratto di sponsor non genera nessun inflow |
| Il report IVA per progetto (VAT OUTFLOW / PROJECT) | **solo l'IVA a carico del team**, risposta del 28/10/2026: è già così, perché somma solo l'IVA che il team paga di tasca sua (fondo del team e merce con controfattura); quella coperta da un fondo di sponsor non compare |
| Q5 casella «paga IVA» | **chiusa**: una sola per sponsor; **tolta il 26/10/2026** (lo dice l'aliquota: 0% = niente IVA) |
| Sponsor che danno soldi in cassa (come «esaving») | **tolti dal menù sponsor** (26/10/2026): si inseriscono come inflow in CASH FLOW; l'11% si paga il primo giorno del trimestre successivo |
| Soldi dello sponsor | **un valore e una data per sponsor e fase**, dentro lo sponsor: niente più contratti da gestire a parte (21/10/2026) |
| Q7 arrotondamento | va bene così |
| Q2 confronto con BANK, Q6 fondo in negativo | ancora aperte |

### Quando esce l'IVA del team (richiesta del 23 ottobre 2026: **in parte fatta**)

Fatto il 26 ottobre 2026: l'IVA dell'**11% sugli inflow** si paga il **primo giorno del trimestre successivo** alla data dell'inflow (§5), non più alla scadenza trimestrale (16/5, 20/8, 16/11, 16/2). Un inflow del 9 gennaio paga l'1 aprile. È la stessa regola della controfattura.

**Ancora da fare** (aspetta una risposta): l'IVA che il team paga sulle **righe del budget** oggi esce alla scadenza trimestrale del trimestre dell'acquisto. La richiesta è cambiarla così:

- l'IVA esce alla **data di pagamento** della fase: per EXPECTED la data EXPECTED della riga, per ACTUAL la data ACTUAL;
- **eccezione, la controfattura** (regalo di tipo C): si paga **il primo giorno del primo trimestre dopo l'acquisto**, con trimestri di calendario. Un acquisto del 20/11/2026 paga il 1/1/2027; uno del 1/1/2027 paga il 1/4/2027.

Per partire serve decidere come deve essere la tabella VAT OUTFLOW / PROJECT (oggi una colonna per scadenza trimestrale: con questa regola non avrebbe più quelle date; proposta: una colonna per mese di pagamento, come il Gantt). Quando sarà fatto le scadenze trimestrali (`getVatRules()` in `lookups.service.ts`) non serviranno più a niente e si tolgono.

Cosa cambia quando si fa: la data `vatDueDate` di ogni riga (`packages/calc/src/lines.ts`), da cui dipendono il Gantt, il CASH FLOW e la tabella per progetto (`vatReport.ts`); e la **riconciliazione col foglio non tornerà più** su queste date, perché è una scelta voluta e non un errore: va documentata come differenza dallo script in [regole-script-attuale.md](regole-script-attuale.md).

Da confermare (le ho assunte così): l'11% si calcola sul valore dell'inflow; il consumo dei fondi segue l'ordine del foglio; la riga non coperta resta segnalata finché non si aggiunge un fondo (nessuna "copertura" con i soldi del team).

**Limite noto**: cambiare il gruppo o il tipo di uno sponsor **non ricontrolla** le righe che lo usano già insieme ad altri (il motore regge, ma una combinazione che oggi non sarebbe ammessa resta com'è finché non si modifica la riga).

## 10. Il fondo senza limite (17 novembre 2026)

Un fondo che **non ha un tetto**: chi lo dà dice di comprare con lui e basta, quindi non c'è una somma che entra e non ha senso un «residuo». A fine anno si vuole solo sapere **quanto si è speso con quel fondo**.

| | |
| --- | --- |
| Come si crea | **New sponsor**, scelta **Gives a fund, no limit**. Stessi campi degli altri (nome, VAT %, gruppo); niente valore, data né «Counts in». Nella tabella SPONSORS è «Fund, no limit» e le celle dei soldi sono vuote |
| IVA | come per un fondo (A): copre netto e IVA **all'aliquota che gli si dà** e il team non paga niente |
| Dove esiste | **in tutte e due le fasi** (dal 21 novembre 2026; prima solo ACTUAL): compare nelle tendine CASH FROM e ALSO FROM di una riga per EXPECTED e per ACTUAL, e il server accetta una riga EXPECTED che lo usa; si può anche renderlo «senza limite» mentre una riga EXPECTED lo usa già (prima `409`) |
| Mai in rosso | il suo saldo è illimitato, come i soldi del team: la riga non risulta mai «corta» e non serve ALSO FROM |
| Con un gruppo | come per gli altri: in ACTUAL può pagare quello che un fondo dello stesso gruppo non copre, se viene dopo di lui |
| Cosa si vede | pagina **CASH FROM**, riquadri **EXPECTED** e **ACTUAL**: una riga con il suo nome, **TOTAL CONTRACT «no limit»**, **SPENT** (netto + IVA di ciò che ha pagato, come per gli altri fondi; in EXPECTED quanto ci si aspetta di spendere con lui) e LEFT VALUE vuoto. La riga c'è anche quando ancora non si è comprato niente (0). Compare anche nelle CASH FROM ANALYSES, per quote delle righe, come ogni fondo |
| Cosa non ha | contratti (la richiesta `PUT /api/budget/funds/:id/contracts/:phase` e un contratto nel `POST` sono rifiutati), inflow, scadenza di un incasso: non entra in «inflow per mese» né in CASH FLOW come soldi che arrivano. Non conta come buco (shortfall) del CASH FLOW |

**Regole del server** (`funds.service.ts`, `budget.service.ts`): solo un fondo (tipo A) può essere senza limite; un fondo che ha dei soldi non diventa senza limite finché i soldi non si tolgono (e un fondo senza limite non può riceverne); il tipo di uno senza limite non si cambia in merce senza togliere prima il flag. Il resto è come per ogni sponsor (nome unico, non si cancella se paga delle righe).

**Nel motore**: `FundInput.unlimited` (`packages/calc/src/snapshot.ts`); `freeIn` in `settle.ts` dà ai fondi senza limite, come ai soldi del team, un saldo `Infinity`, e per questo `shortCents` è sempre 0; `fundSummary` (`funds.ts`) ha una riga per ogni sponsor senza somma (fondo senza limite o merce) in **tutte e due le fasi**, con `totalContractCents` e `leftCents` a `null`; lo speso è il netto + l'IVA delle sue quote e, per la merce (la cui quota porta solo l'IVA), il netto della riga più l'IVA della controfattura.

**La merce nei riquadri (21 novembre 2026).** Uno sponsor che dà merce (tipi B e C) non ha somma né limite, e copre sempre l'intero netto delle righe: come il fondo senza limite, il riquadro dice **quanto si spende con lui**. SPENT è il valore pieno di ciò che si compra: il **netto** della riga per il tipo B (niente IVA), il netto **più l'11% di IVA della controfattura** per il tipo C (l'IVA la paga il team di tasca sua, ma fa parte del valore comprato). Non c'è un valore né un tetto da controllare, e non entra nel buco (shortfall) di CASH FLOW. La riga compare in EXPECTED e in ACTUAL, con 0 se non ha righe.

**Differenze di cui tenere conto**: non esiste nel foglio né nello script (la riconciliazione col foglio non lo conosce: su un database che ne ha uno segnala «the engine has it with no limit»). La migrazione `0031_unlimited_fund.sql` aggiunge la colonna `fund.unlimited` (falso di base: nessun dato cambia) e un vincolo (`fund_unlimited_is_a_sponsor_fund`: solo uno sponsor di tipo «fund»). Una **nuova stagione** copia i suoi fondi, anche senza limite.

## 11. Il Gantt di ogni sponsor (7 dicembre 2026)

Sotto le tabelle per area, il GANTT ha le **schede dei fondi**: **Team's fund** e uno per sponsor (quelli del riepilogo di CASH FROM della fase scelta: chi ha soldi nella fase, e chi non ha una somma, merce o fondo senza limite). La scheda scelta si ricorda in quel browser (`erp.gantt-fund`), anche passando fra EXPECTED e ACTUAL.

- La tabella è quella del Team's fund: per mese **INFLOW** (i contratti, alla loro data; un contratto senza data conta dal primo mese), **OUTFLOW ALL**, l'outflow per categoria senza IVA, **OUTFLOW VAT** e **FINAL ALL** (quanto resta allo sponsor), con il grafico dell'outflow. I mesi sono quelli di quel fondo.
- Ciò che una riga prende da un fondo è la stessa regola di CASH FROM (`drawnFrom` in `funds.ts`): netto e IVA della sua quota; per la merce il valore netto della riga, più l'IVA della controfattura (che paga il team).
- Per la merce e il fondo senza limite non ci sono soldi: niente INFLOW né FINAL, solo l'outflow.
- Le righe **senza data d'acquisto** non sono in nessun mese: sotto la tabella si dice quanto valgono. FINAL dell'ultimo mese meno quella cifra è il «cash left» di CASH FROM.
- Codice: `sponsorFunds` in `packages/calc/src/gantt.ts`, `Funds` e `FundTable` in `modules/budget/GanttPage.tsx`.

## 9. Prove

- `packages/calc/src/settle.test.ts` (16): regali B e C, aliquota dello sponsor, il fondo che copre l'IVA (anche a 0%), più fondi (resto, ordine del foglio, ultimo fondo in negativo, netto che ci sta con l'IVA, fino a sei fondi uno dopo l'altro), righe senza fondo. I numeri dei casi con più fondi sono calcolati a mano prima di lanciare il test.
- `packages/calc/src/cash.test.ts` (8) e `vat.test.ts`: l'11% sugli inflow e il giorno in cui si paga (ultimo giorno del trimestre, primo giorno, anno bisestile; `firstDayOfNextQuarter` confrontato con un calcolo indipendente su ogni giorno dal 2000 al 2100), CASH FLOW, Gantt, saldi.
- `apps/api/src/modules/budget/funds.routes.test.ts` e `budget.routes.test.ts`: definizione dello sponsor e sue regole, nomi unici (anche in parallelo), i soldi dello sponsor (messi, sostituiti, tolti, anche insieme), combinazioni rifiutate con il motivo, un cambiamento rifiutato non tocca la riga.
- Riconciliazione col foglio (`pnpm reconcile`, anche `-- --db` dopo `load --replace`): **1.995 controlli uguali**, con le aliquote ora prese dallo sponsor e anche dopo il 26/10/2026 (il foglio non ha inflow e tutti i suoi sponsor coprono l'IVA).
- **L'11% fisso del tipo C** (`funds.routes.test.ts`, `lookups.routes.test.ts`): un tipo C creato con 22% o 0% o senza aliquota è salvato a 11; passando da «Fund 22%» a tipo C diventa 11 e tornando a «Fund» resta 11 ma si può cambiare; cambiarne l'aliquota è ignorato; un fondo deve ancora sceglierla; il valore fisso non dipende dall'elenco delle aliquote (anche togliendo 0 e 11 da Settings). Nel browser: il form mostra 0% o 11% bloccato, la cella della tabella è solo testo. La migrazione `0012` porta a 11 gli sponsor di quel tipo che avessero un'altra aliquota (nei dati di sviluppo non ce n'è nessuno).
- **Sponsor di merce e fornitori** (`funds.routes.test.ts`, 5; `budget.routes.test.ts`, 6): creazione (con e senza IVA, non per un fondo di soldi), fornitore già presente in un'altra grafia, passaggio da soldi a merce, rinomina (anche solo delle maiuscole, e con un nome già preso), cancellazione che lascia il fornitore; nella riga: il fondo completa il fornitore (al posto di Amazon, e solo nella sua fase), una riga fatta già pagata dallo sponsor, il fornitore completa il fondo, nessun effetto per ciò che non è merce da sponsor, entrambi scelti insieme, togliere uno non tocca l'altro, un capo area. Togliendo le due regole i test falliscono (7 su 11). Nel browser: lo sponsor creato dal form compare in BOUGHT FROM, e le celle CASH FROM e BOUGHT FROM della griglia si completano in entrambe le direzioni.
- **Fondo senza limite** (§10): `settle.test.ts` (4: paga con l'IVA all'aliquota del fondo, mai corto, prezzo scritto con l'IVA, paga il resto di un fondo dello stesso gruppo), `funds.test.ts` (3: la riga in ACTUAL con lo speso e i `null`, la riga anche in EXPECTED, c'è anche senza acquisti), `funds.routes.test.ts` (8: creazione, solo un fondo, niente soldi, da fondo con soldi, offerto in tutte e due le fasi, diventa senza limite anche con righe EXPECTED, cancellazione), `budget.routes.test.ts` (3: paga in ACTUAL, paga anche in EXPECTED, paga il resto di un fondo del gruppo), `views.routes.test.ts` e `seasons.routes.test.ts` (1 ciascuno). Tolta la regola `freeIn` dal motore, quattro prove cadono. **Merce nei riquadri** (`funds.test.ts`, 3: EXPECTED con netto più IVA della controfattura, ACTUAL, riga a 0 senza acquisti; `settle.test.ts`: il regalo senza righe ha la riga a 0; `views.routes.test.ts`: merce senza e con IVA in tutte e due le fasi e fuori dallo shortfall).
- Migrazione `0009` provata su una copia dei dati reali che aveva ancora uno sponsor in cassa: è diventato un inflow Expected, senza data, dello stesso valore.
- Controllo di mutazione: togliere il tetto dei fondi, la divisione per `1 + aliquota` o la regola «il team paga sempre l'IVA di un regalo» fa fallire i test.
