# Prestazioni: obiettivi, requisiti, misure e cosa manca

Questo è **il** documento delle prestazioni: in testa gli obiettivi, i requisiti con il loro stato e i risultati in breve; sotto (§1–§7) come si misura, i numeri completi e la storia delle misure. La sicurezza ha il suo: [sicurezza.md](sicurezza.md).

**Stato:** il benchmark del server c'è dal 26 novembre 2026 (passo G0 della fase G, [moduli-architettura.md](moduli-architettura.md)), nato per dire con numeri che spostare il codice **non lo ha reso più lento e non ha cambiato nessuna risposta**. Aggiornato al 13 dicembre 2026.

## Obiettivi

- **Nessuna attesa che si senta** nel lavoro di tutti i giorni: aprire una pagina, salvare una casella, cercare, filtrare.
- **Reggere la crescita**: la squadra di oggi, e cinque volte tanto (più stagioni, più movimenti, più persone in REGISTRY), senza riscrivere niente.
- **Nessun numero diverso per andare più veloci**: ogni ottimizzazione deve dare le stesse risposte, al centesimo.
- **Sapere invece di indovinare**: si corregge solo ciò che una misura mostra lento.

## Requisiti e stato

Tempi del **server** (mediana, sul computer di sviluppo, §1). «Reale»: i dati di una stagione della squadra; «stress»: cinque volte tanto (§2). Le soglie sono una proposta del 13 dicembre 2026, da cambiare se la squadra la pensa diversamente.

| # | Requisito | Stato | Ultima misura |
| --- | --- | --- | --- |
| R1 | Ogni pagina del budget, della tesoreria e dell'inventario: **< 100 ms** alla taglia reale, **< 300 ms** allo stress | rispettato | massimo 36 ms reale (analisi dei fornitori), 231 ms stress (PENDING, componenti) (§3) |
| R2 | Ogni salvataggio: **< 50 ms** alla taglia reale | rispettato | budget e tesoreria 1–4 ms (§3); REGISTRY 33 ms una casella, 25 ms un modulo pubblico inviato (§8). Allo stress REGISTRY sale a 143 e 108 ms: da tenere d'occhio |
| R3 | Un cambio fatto per la velocità **non cambia nessuna risposta** | rispettato | ogni corsa confronta l'impronta delle risposte con la baseline (§2) |
| R4 | Una modifica non rende una pagina più lenta del **10% e di 1 ms** insieme | regola | §5 |
| R5 | REGISTRY, una tabella di persone come quella della squadra (circa 700 record, 70 campi, collegamenti, lookup, formule, regole per righe): elenco, filtro e ricerca **< 100 ms** reale, **< 500 ms** a cinque volte tanto | rispettato | reale 15–34 ms, stress 57–117 ms (§8) |
| R6 | Un modulo pubblico: aprirlo e inviarlo **< 100 ms** alla taglia reale | rispettato | 9 e 25 ms (§8) |
| R7 | Import di REGISTRY: 1.000 righe **< 5 s** | rispettato | il controllo di 700 righe 14 ms, di 3.500 righe 66 ms, dopo la correzione del §8 (prima 48 e 794 ms) |
| R8 | Nel browser, nessun blocco **> 100 ms** salvando una casella o scrivendo nella ricerca | rispettato | registro di cassa 0–63 ms (§7); ricerca nella griglia di REGISTRY (642 righe, 67 colonne) 84 ms in modalità sviluppo (§8) |
| R9 | JavaScript della prima pagina **< 250 KB** gzip | rispettato | 176 KB (§7) |

## Risultati in breve

- Il **server** del budget, della tesoreria e dell'inventario è dentro i requisiti con margine: alla taglia reale tutto sotto i 50 ms. Quasi tutto il tempo delle pagine del budget è la lettura e il calcolo dello snapshot della stagione (24 ms su 29), che cresce in modo lineare (§4).
- Il **sito** era il collo di bottiglia e lo è stato corretto il 30 novembre 2026: righe che si ridisegnano solo se cambiano, pagine caricate quando si aprono (§7).
- **REGISTRY** (misurato dal 13 dicembre 2026, §8) è dentro i requisiti. Il costo fisso è leggere e calcolare in memoria le tabelle che servono a ogni richiesta: 10 ms alla taglia reale, 46 ms allo stress, anche per un record solo. Cresce in modo lineare. L'import cresceva come righe × record ed è stato corretto.

## Cosa c'è e cosa no

| C'è | Non c'è (ancora) |
| --- | --- |
| benchmark del server su una stagione inventata a due taglie, con baseline e confronto delle risposte (§1–§3); REGISTRY con una tabella di persone, regole, un modulo pubblico e un import (§8) | |
| la regola per le modifiche grandi (§5) | il benchmark in CI: si lancia a mano, perché i tempi dipendono dal computer |
| le misure del sito nel registro di cassa (§7) e nella griglia di REGISTRY (§8, in modalità sviluppo) | il sito compilato per la produzione su REGISTRY; il telefono |
| | più richieste insieme (pochi utenti: per ora non serve) |
| | misure sul server vero (non c'è ancora) |

## Cosa si fa adesso

1. ~~Aggiungere REGISTRY al benchmark~~ e ~~la sua griglia nel browser~~: fatti il 13 dicembre 2026 (§8); corretto l'import.
2. Da tenere d'occhio, senza correggere finché restano dentro i requisiti: il salvataggio di una casella di REGISTRY allo stress (143 ms, perché rilegge tutta la tabella), la ricerca allo stress (117 ms), i salti lunghi nella griglia (blocchi fino a 111 ms in modalità sviluppo; da rimisurare sul sito compilato).

## 1. Come si lancia

```bash
docker compose exec api sh -c "cd /app/apps/api && BENCH=1 npx vitest run test/perf"
```

(`pnpm bench` è lo stesso comando, ma nel contenitore il `package.json` è quello dell'immagine: lì funziona solo dopo averla ricostruita.)

- Gira sul **database di prova** (`erp_test`, ricreato da zero a ogni lancio): non tocca i dati di sviluppo. Dura circa un minuto.
- `BENCH_SCALES=real` misura solo la taglia reale (circa 10 secondi); `BENCH_SAVE=1` scrive i numeri di questa corsa come nuova **baseline** in `apps/api/test/perf/baseline.json`.
- Le prove normali (`pnpm test`) non lo eseguono: i suoi 3 test risultano «saltati».
- Stampa, per ogni pagina, la **mediana** e il **p95** in millisecondi, i kilobyte della risposta, la **differenza dalla baseline** e se **la risposta è la stessa**.

## 2. Cosa misura e come

| Cosa | Come |
| --- | --- |
| i dati | una stagione inventata e sempre uguale (`apps/api/test/perf/dataset.ts`, con un seme fisso). **Taglia `real`**: 1.000 righe di budget, 2.500 movimenti del registro, 500 pezzi: quello che la squadra può avere. **Taglia `stress`**: cinque volte tanto. Con il registro che dà il BANK, sponsor, rate, pagamenti legati alle righe, arrivi e componenti |
| il giorno | fissato al 26 novembre 2026, così ciò che dipende da oggi (giorni di attesa, inflow in ritardo) è uguale a ogni corsa |
| le richieste | `app.inject` dentro lo stesso processo, con il cookie di un admin: misura il **server** (permessi, calcolo, database, JSON), non la rete |
| i giri | 3 di riscaldamento e 15 misurati per pagina; si guarda la **mediana** |
| la risposta | un'impronta (sha1) del corpo. Il confronto dice «same answer» o **«DIFFERENT ANSWER»** (le righe dello storico hanno un'ora fissa, perché l'ora di inserimento cambierebbe la risposta a ogni corsa): è la prova che spostare il codice non ha cambiato un centesimo. Lo snapshot (l'input del calcolo) è confrontato con le righe in ordine qualsiasi, perché il database può dare in un altro ordine le righe di una query senza ORDER BY |
| le pagine | 31 pagine (21 del budget, del registro e dell'inventario, 10 del nucleo: stagioni, Settings, utenti, storico, aree, liste) e la lettura dello snapshot (`calculation: snapshot of the season`), con nomi che restano uguali quando gli indirizzi cambiano (G4–G6): nella prova si aggiorna solo l'indirizzo |
| i contratti | quanto costa una chiamata al meccanismo di `core/contracts.ts` (§4) |

| i salvataggi | dal 30 novembre 2026, dopo le pagine (cambiano i dati): una casella del registro, un movimento nuovo, una casella del budget. Si misura la risposta al salvataggio; le pagine che poi si rileggono sono già misurate sopra. La risposta non si confronta (porta id e versioni nuove): nella baseline contano solo i tempi |

**Cosa non misura:** più richieste insieme, la rete e il browser (la tabella e i grafici del sito: §7).

## 3. I numeri di riferimento (baseline rinnovata tutta il 7 dicembre 2026)

Rinnovata **tutta** perché è cambiata la stagione inventata: senza lo sponsor parziale i numeri a caso di `dataset.ts` cadono diversamente, quindi quasi tutte le risposte sono diverse dalla baseline di prima, e i tempi di prima e di dopo non si confrontano riga per riga. Entrano nella baseline anche le due pagine di REGISTRY e i tre salvataggi. La corsa di conferma: 70 confronti «same answer», nessun «DIFFERENT ANSWER», e nessuna pagina più lenta del 10% **e** di 1 ms (sopra il 10% solo indirizzi da meno di 2 ms). Misura dei contratti a 110 ns: computer quasi libero. Due righe da stress sono salvate un po' alte (il foglio di un'area 130 ms e `budget: funds summary` 135; nella conferma 116 e 111).

Millisecondi, mediana di 15 richieste, su questo computer (Docker su Mac). **I numeri si confrontano solo sullo stesso computer.**

| Pagina | real: mediana | real: p95 | real: KB | stress: mediana | stress: p95 | stress: KB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| calculation: snapshot of the season | 24.11 | 27.7 | 774 | 95.79 | 110.55 | 3254 |
| me (every page starts here) | 0.78 | 1.1 | 0 | 0.63 | 0.76 | 0 |
| core: seasons | 1.03 | 1.18 | 0 | 1.2 | 1.31 | 0 |
| core: settings | 1.44 | 1.86 | 0 | 2.12 | 2.3 | 0 |
| core: users | 1 | 1.08 | 0 | 0.95 | 2.52 | 0 |
| core: history | 1.44 | 1.59 | 20 | 1.21 | 1.33 | 20 |
| core: history of a table | 1.42 | 3.45 | 20 | 1.3 | 1.36 | 20 |
| core: areas | 0.64 | 0.68 | 0 | 0.47 | 0.57 | 0 |
| core: categories | 0.61 | 0.64 | 0 | 0.44 | 0.55 | 0 |
| inventory: units | 0.63 | 0.67 | 0 | 0.42 | 0.59 | 0 |
| inventory: places | 0.65 | 0.76 | 1 | 0.62 | 0.67 | 1 |
| core: settings of the calculation | 0.8 | 0.91 | 0 | 0.83 | 0.94 | 0 |
| budget: area sheet | 28.98 | 31.66 | 315 | 129.57 | 341.59 | 1590 |
| budget: funds | 1.25 | 1.6 | 6 | 1.29 | 1.48 | 6 |
| budget: CASH FLOW | 34.48 | 48.07 | 2 | 151.22 | 216.59 | 2 |
| budget: gantt expected | 30 | 30.99 | 102 | 130.57 | 170.11 | 246 |
| budget: gantt actual | 30.83 | 32.11 | 96 | 123.51 | 153 | 229 |
| budget: TOTAL | 31.39 | 64.08 | 113 | 117.83 | 223.19 | 408 |
| budget: funds summary | 27.96 | 29.95 | 4 | 135.4 | 158.83 | 4 |
| budget: analysis of the funds | 34.21 | 81.84 | 30 | 152.94 | 248.54 | 30 |
| budget: analysis of the suppliers | 35.82 | 66.14 | 68 | 154.82 | 195.75 | 69 |
| budget: items view | 28.23 | 29.13 | 271 | 119.02 | 138.19 | 995 |
| budget: inflows | 6.54 | 11.8 | 8 | 27.81 | 41.49 | 8 |
| treasury: register | 7.78 | 8.86 | 353 | 37.68 | 52.05 | 1723 |
| treasury: financial statement | 5.32 | 6.09 | 9 | 26.85 | 27.61 | 9 |
| treasury×budget: TO PAY | 31.03 | 49.01 | 263 | 114.63 | 186.03 | 1378 |
| treasury×budget: payments to tie | 1.41 | 1.61 | 4 | 2.58 | 2.74 | 22 |
| treasury×budget: lines to pay | 28.04 | 39.54 | 86 | 106.8 | 121.6 | 453 |
| inventory: items | 8.76 | 9.97 | 173 | 34.74 | 35.28 | 872 |
| inventory×budget: PENDING | 34.5 | 43.49 | 222 | 231.04 | 248.91 | 1171 |
| inventory: components | 16.06 | 18.41 | 4 | 230.51 | 251.31 | 21 |
| inventory: statistics | 31.61 | 58.99 | 11 | 131.97 | 152 | 53 |
| inventory: lists of Settings | 1.35 | 1.66 | 2 | 2.66 | 3.07 | 2 |
| registry: movements | 23.43 | 50.7 | 400 | 54.74 | 57.83 | 401 |
| registry: budget lines | 46.56 | 191.31 | 771 | 136.79 | 160.53 | 782 |
| save: a cell of the register | 1.27 | 2.8 | 0 | 3.6 | 35.35 | 0 |
| save: a new movement | 1.03 | 1.25 | 0 | 2.31 | 5.88 | 0 |
| save: a cell of the budget | 1.05 | 1.18 | 0 | 1.17 | 1.71 | 0 |

**Come si rinnova:** con `BENCH_SAVE=1`, solo quando il computer è libero (niente browser o build che girano: alla chiusura di G4 una corsa salvata con il pannello del browser aperto aveva pagine al +10–15%, ed è stata rifatta), poi una seconda corsa di conferma senza salvare.

**Rumore:** ripetendo la corsa, la mediana cambia di circa ±5%, e fino a ±25% nelle pagine sotto i 3 ms o dove qualcos'altro gira sul computer. Un cambio sotto il 10% non vuol dire niente; il p95 è più instabile ancora.

**Gli anni e i periodi del registro (1 dicembre 2026).** La risposta di `/api/treasury/register` e di `/api/treasury/statement` cambia forma apposta (`period`, `openings`, `removable` al posto di `year`, `opening`, `openingSet`), quindi le loro righe davano «DIFFERENT ANSWER» alle due scale; tutte le altre 62 risposte sono identiche. Rinnovate **solo quelle quattro righe** di `baseline.json` (copiate da una corsa con `BENCH_SAVE=1`, il resto del file rimesso com'era). I tempi restano dentro la regola: il registro 7,9 ms alla taglia reale (+0,4 ms: legge anche gli anni aggiunti, in parallelo, e calcola le righe dei saldi) e 36,7 ms alla taglia stress; il rendiconto 5,3 e 27,3 ms. La macchina non era ferma (indicatore dei contratti a 120 ns).

## 4. Cosa se ne ricava

- **Alla taglia reale ogni pagina risponde in meno di 50 ms**; alla taglia cinque volte più grande in 100–250 ms. Non c'è niente da correggere oggi.
- **Quasi tutto il tempo delle pagine del budget è la lettura dello snapshot**: 24 ms su 29 alla taglia reale (96 su 113 allo stress). Ogni pagina rilegge e ricalcola tutta la stagione. Cresce in modo lineare con le righe, ed è il punto a cui guardare se un giorno servisse andare più veloci. Non lo tocca la fase G, e le porte di G6 fanno le **stesse query**, solo divise per proprietario.
- **Due pagine escono dalla riga allo stress:** PENDING (240 ms) e l'elenco dei componenti (238 ms, e non passa dallo snapshot: calcola i costi di tutti i pezzi che si fanno). Alla taglia reale sono 35 e 14 ms. Da tenere d'occhio, fuori dalla fase G.
- **I contratti costano poco:** una domanda a una porta (`contracts.ask`) è circa 100 ns, contro i 6 ns di una chiamata normale; una query al database costa almeno 100.000 ns. La differenza è un millesimo di una query. Il meccanismo non tiene elenchi fatti a ogni chiamata: cerca in una mappa e scorre pochi elementi.
- **Lo stato dei moduli** (G8) si leggerà **una volta per richiesta**, non a ogni domanda (`activeOwners` in `core/contracts.ts` lo costruisce da un'unica lettura), e solo nelle richieste di un modulo. Lo si controlla con `/api/me`, che oggi costa 0,7 ms: se dopo G8 sale, qualcosa legge più del dovuto.

- **G4, tappa 3 (il ponte tesoreria×budget):** tutte le risposte identiche alla baseline, e i tempi dentro il rumore alla taglia reale e a quella da stress (due corse). Il registro era la pagina più colpita: l'elenco di ciò a cui è legato ogni movimento passava da un join a due letture più le etichette di migliaia di righe, +28% alla prima misura. Il costo era la lista di id: passata come **un solo parametro** (`anyOf`, `core/sql.ts`) la lettura delle etichette scende da 9,4 a 2,2 ms a 3.273 righe pagate, e il registro torna entro il rumore (+1% / +11% alla taglia reale, +5% / +10% allo stress). Prima della correzione, una corsa con il computer occupato aveva dato +28…+84% su pagine che il codice non ha toccato: **un cambio grande su tutte le pagine insieme è il computer, non il codice**; si ripete la corsa.

- **G4, tappa 4 (gli indirizzi):** le pagine del registro e del ponte si misurano ai nuovi indirizzi (`/api/treasury/…`, `/api/treasury-budget/…`; i nomi delle righe non cambiano) e tutte le risposte sono identiche. Il registro ora legge i movimenti e i loro legami **insieme** (`Promise.all`), non uno dopo l'altro: con il ponte i legami costano due letture in più, e così il registro torna come prima (+2% alla taglia reale, +8% allo stress, dove nelle corse precedenti stava fra +5% e +13%).
- **Il foglio di un'area allo stress** è stato fra +7% e +25% in tutte le corse di G4, ma il suo unico lavoro sul server è lo snapshot, che nelle stesse corse è fra -8% e +4%. È la baseline a essere fortunata: lì il foglio dell'area (105,7 ms) costa quanto lo snapshot da solo (105,2 ms), mentre nella baseline di prima costava 12 ms più dello snapshot (105,4 contro 93,4), come ci si aspetta dal calcolo e da 1,7 MB di risposta. Rinnovata alla chiusura di G4 (§3).

- **G5, tappe 1 e 2 (i legami con il budget in tabelle del ponte; le liste dell'inventario nel suo modulo):** con il computer libero (la misura dei contratti di nuovo a 107–123 ns), tutte le risposte identiche alla baseline di fine G4 tranne una voluta: `core: settings` (`GET /api/settings`) non ha più unità, posti e campi, che stanno nella pagina nuova `inventory: lists of Settings` (`GET /api/inventory/lists`, 1,2 ms alla taglia reale). `core: units` e `core: places` si misurano ai nuovi indirizzi (`/api/inventory/units`, `/locations`) con lo stesso nome, e rispondono uguali. Tempi dentro il ±10% in tre corse; l'elenco degli articoli alla taglia reale +7…+12% (+0,5–1 ms: le due letture dei legami dei movimenti), sotto 1 ms. Prima, con il computer occupato, tutte le pagine erano al +30…+60% e la misura dei contratti a 145–195 ns: quelle corse non valgono.

- **G5, tappa 3 (il ponte inventario×budget):** tutte le risposte identiche (tranne `core: settings`, cambiata apposta nella tappa 2), tempi dentro il rumore in tre corse. Lo snapshot chiede ARRIVED a una porta: il ponte legge i suoi legami e chiede all'inventario quantità e date dei movimenti (una lista di id come un solo parametro), e lo snapshot resta com'era (-5…+1%). L'elenco degli articoli alla taglia reale +10…+12%, cioè 0,8–0,9 ms: le due letture dei legami dei movimenti, sotto la soglia di 1 ms.

- **G6 (il budget in un modulo):** tutte le risposte identiche alla baseline di fine G5, tranne `core: settings`, che dalla tappa 1 non ha più gli interruttori del calcolo (ora `/api/budget/lookups/settings`): solo quella riga della baseline è rinnovata. Una baseline intera nuova **non** è stata salvata: in quattro tentativi il computer era occupato (la misura dei contratti a 109–163 ns contro 101, pagine di tutti i moduli oltre il +10% insieme, anche lo snapshot misurato da solo, che G6 non tocca); un confronto con il computer meno carico dà le pagine del budget fra -3% e +12%. Si rinnova a computer libero, prima della prossima tappa che ne ha bisogno.

- **G8, tappa 1 (gli interruttori):** il cancello legge gli interruttori **una volta a ogni richiesta**, tutte, non solo quelle di un modulo (serve a `currentActive()` anche nel nucleo: `/api/settings` chiede ai moduli accesi chi usa una categoria). Costa una query piccola, circa 0,05–0,2 ms: si vede in percentuale sugli indirizzi da meno di 1 ms (fino a +40% su `inventory: places` allo stress, da 0,5 a 0,7 ms) e sparisce nelle pagine del budget e dei ponti (fra −9% e +3%). Nessuna pagina oltre la regola del §5 (+10% e +1 ms insieme). Tutte le risposte identiche tranne `me`, che dice anche i ponti e i quattro moduli: rinnovata solo quella riga della baseline. Misura dei contratti a 112–122 ns (computer un po' occupato).

- **G8, tappe 2 e 3 (il sito che si spegne a pezzi, l'area ADMINISTRATION solo con il registro):** le 66 risposte identiche alla baseline, le pagine pesanti fra −12% e +3%; sugli indirizzi più piccoli resta il costo della lettura degli interruttori (sotto 1 ms). Misura dei contratti a 113 ns: computer non libero, baseline non rinnovata (si rinnova a computer libero, quando la misura torna a 101–105 ns).

- **Fase D, tappa 1 (gli ordini nel server):** TO PAY e le righe da pagare portano l'ordine di ogni riga, e TO PAY anche se la persona può raggrupparla e gli ordini della stagione (due letture piccole in più, limitate alle stagioni mostrate). Cambiano apposta le risposte di `me` (due permessi nuovi), di TO PAY e delle righe da pagare: rinnovate solo quelle tre righe della baseline (la taglia grande misurata da sola, a computer più tranquillo). Con il controllo «può raggruppare» fatto una volta per area, TO PAY è a −4%…+9% e le righe da pagare a −1%…+6% nelle corse complete; le altre 63 risposte identiche. **Da sapere:** lanciare una taglia sola (`BENCH_SCALES=stress`) dà «DIFFERENT ANSWER» sulle risposte con gli id (lo snapshot, i fondi, il foglio di un'area), perché i dati di prova nascono con id diversi: le risposte si confrontano solo con le due taglie in fila, come è registrata la baseline.

- **Dopo le fasi D e F** (30 novembre 2026, tre corse): tutte le risposte identiche alla baseline; alla taglia reale le pagine pesanti fra 28 e 37 ms (−8%…+10%). Nelle prime due corse CASH REGISTER era a +29% e +18% (9,7 e 8,9 ms contro 7,5): alla terza, a computer più libero, è a **8,0 ms (+6%)**. Era rumore, non c'è niente da correggere.
- **I conti come lista** (1 dicembre 2026, [registro-di-cassa.md](registro-di-cassa.md), §4 «I conti»): il registro legge anche i conti (una query piccola, in parallelo alle altre) e la risposta dice `accounts`: «DIFFERENT ANSWER» solo per `treasury: register` alle due taglie, voluto, e rinnovate a mano solo quelle due righe; tutte le altre 50 risposte identiche, tempi nel rumore (`treasury: register` +2% e +1%, TO PAY −4% e +1%). Il BANK fa una query in più (i conti) a ogni lettura dello snapshot: non si vede.
- **I salvataggi** (taglia reale, stessa corsa): una casella del registro **1,2 ms**, un movimento nuovo **0,9 ms**, una casella del budget **1,2 ms**, storico e numero per Ctrl+Z compresi. Il server non è ciò che si sente quando si modifica una riga.

## 5. La regola per i passi della fase G

Alla fine di **ogni passo** (G1–G8) si rilancia il benchmark e si confronta con la baseline:

1. **nessuna risposta «DIFFERENT ANSWER»** (un cambio voluto si dice e si spiega, poi si rinnova la baseline);
2. **nessuna pagina più lenta del 10% e di 1 ms** sulla mediana, a entrambe le taglie (le pagine del nucleo stanno sotto i 5 ms: lì un +10% è rumore; si ripete la corsa se il dubbio resta);
3. se una delle due non vale, **ci si ferma** e lo si dice all'utente prima di andare avanti.

Dopo G4–G6 si aggiornano gli indirizzi nell'elenco delle pagine di `perf.test.ts` (fatto per G4 e G5); nuove pagine pesanti (gli ordini della fase D) si aggiungono all'elenco e alla baseline nello stesso lavoro.

## 6. Dove sta

| File | Cosa |
| --- | --- |
| `apps/api/test/perf/perf.test.ts` | le misure (pagine e salvataggi), il confronto e la stampa |
| `apps/api/test/perf/dataset.ts` | la stagione inventata |
| `apps/api/test/perf/baseline.json` | i numeri e le impronte di riferimento (`real` e `stress`) |

**REGISTRY con le tabelle del sito** (1 dicembre 2026): il benchmark misura anche `registry: movements` e `registry: budget lines` (nella baseline dal 7 dicembre 2026). Alla taglia reale 25–46 ms e 47–85 ms in tre corse, sotto la soglia di 150 ms; da stress 107 e 245 ms. Budget lines calcola **ogni** stagione: quando saranno molte, la mossa è caricare le stagioni chiuse solo se servono.

## 7. Il sito nel browser (30 novembre 2026)

Il server non era il collo di bottiglia, il sito sì: CASH REGISTER con i suoi 815 movimenti (27.000 elementi nella pagina) si ridisegnava **tutto** a ogni pannello aperto, lettera cercata e salvataggio; e il sito si scaricava tutto al primo accesso.

**Cosa è cambiato**

| Cosa | Dove |
| --- | --- |
| una riga del registro si ridisegna **solo quando cambia qualcosa di suo** | `modules/treasury/MovementRow.tsx` (`memo`). Ciò che riceve resta lo stesso oggetto fra un disegno e l'altro: le scelte (`useMemo`) e le funzioni (`useCallback`) della pagina, i punti di aggancio (`useSlot` in `core/slots.tsx`, `useManifests`, i `fills` della `Shell`) |
| la ricerca nel registro non aspetta le righe | `useDeferredValue` in `RegisterPage.tsx` |
| una casella o una spunta **mostra subito il valore nuovo** mentre si salva, e torna da sola a quello di prima se il salvataggio è rifiutato | `core/useSaving.ts`, usato da `EditCell` e `CheckCell` (`core/`). I totali non si anticipano mai: li calcola il server |
| un salvataggio è «finito» quando i dati nuovi sono **disegnati** | `core/useAction.ts` |
| un solo confronto di testi per tutti gli ordinamenti | `core/sort.ts` (`Intl.Collator`) |
| **le pagine si caricano quando si aprono** (P6) | `lazyPage` in `core/lazyPage.tsx`, nei manifesti. Due secondi dopo la prima pagina si caricano da sé le altre, una alla volta: aprirle aspetta solo i dati. Una pagina il cui file non c'è più (versione nuova online) o senza connessione dice «This page could not be loaded» con «Reload», e il resto del sito funziona. `manifests.test.ts` controlla che nessuna pagina o sezione di Settings sia importata direttamente |

**Le misure** (registro vero, 815 movimenti; «blocco» = quanto il browser resta fermo; nessuna scrittura: le risposte ai salvataggi erano finte)

| | prima, sviluppo | dopo, sviluppo | prima, produzione | dopo, produzione |
| --- | ---: | ---: | ---: | ---: |
| aprire il pannello di una riga | 266–420 ms | 42–107 ms | 97–161 ms | 29–76 ms |
| chiuderlo | 233–238 ms | 27–69 ms | 65–122 ms | 40–67 ms |
| aprire una casella con una scelta | 45 ms | 12–14 ms | 21–75 ms | 17–46 ms |
| una lettera nella ricerca | 40–1144 ms | 30–91 ms | 60–153 ms | 7–133 ms |
| salvare un importo che sposta 775 saldi | non misurato | 216–286 ms | 60–64 ms | 50–65 ms |
| aprire la pagina dal menù | non misurato | 130–156 ms | 141–174 ms | 129–170 ms |
| JavaScript della prima pagina (gzip) | | | **701 KB** | **176 KB** |
| HOME pronta (`DOMContentLoaded`, sullo stesso computer) | | | 194 ms | 65 ms |

- **Una regressione trovata e corretta il 1 dicembre 2026.** Con i conti come lista, le colonne della pagina si ricalcolavano a ogni risposta del registro (`useMemo` su `register.data`), quindi ogni salvataggio dava a tutte le 815 righe un oggetto nuovo: spuntare «Check fattura» fermava il browser 257–324 ms in sviluppo. Ora dipendono da `register.data.accounts`, che resta lo stesso finché non cambia un conto: 0–63 ms, in CASH REGISTER e in CASH LEDGER. Lezione: ciò che si passa alle righe non deve dipendere da un oggetto che cambia con ogni movimento.
- Salvare un **importo o una data** ridisegna le righe dopo, perché il loro PROGRESSIVO cambia davvero: è il caso che resta come prima. Non si sente, perché il valore nuovo è già nella casella.
- Aprire la pagina resta come prima: disegna 815 righe. Se un anno ne avesse qualche migliaio, la mossa dopo è disegnare solo le righe in vista, ma Download e la ricerca del browser leggono la tabella intera.
- Provato e **scartato**: icone disegnate a mano al posto di Font Awesome (−15% sul salvataggio in sviluppo; non vale cambiare 30 punti del sito).
- Il pezzo più grande è la griglia (AG Grid, 322 KB gzip): arriva solo con le pagine del budget e le tabelle del registro delle anagrafiche.

## 8. REGISTRY (13 dicembre 2026)

**Cosa si misura.** `apps/api/test/perf/registry-dataset.ts` fa, dopo le pagine e i salvataggi di sempre (così le loro risposte non cambiano), una tabella di persone come quella della squadra: Areas (10), Projects (50, collegati alle aree), People con circa 70 campi (scelte, scelte multiple, due collegamenti, un lookup, una formula, un rollup, una data, un numero, 55 testi), 700 persone alla taglia reale e 3.500 allo stress, con i loro collegamenti. Le tabelle, i campi, le viste e le regole passano dall'API; i record sono scritti direttamente, con date fisse (così due corse danno le stesse risposte). Le regole di accesso sono di tutti i tipi: per gruppo con campi nascosti, solo sui record di un filtro, sul proprio record. C'è un modulo pubblico con una cascata e un controllo con formula.

**I numeri** (mediana, ms, corsa del 13 dicembre 2026 salvata nella baseline e confermata da una seconda corsa: 90 risposte uguali)

| Pagina | reale | stress |
| --- | ---: | ---: |
| le prime 100 persone | 17 | 64 |
| 1.000 persone | 33 | 85 |
| filtrate (`where`) | 17 | 65 |
| cercate | 25 | 113 |
| ordinate per una formula | 17 | 69 |
| raggruppate | 17 | 65 |
| una persona | 10 | 46 |
| la tabella (campi e viste) | 10 | 46 |
| le prime 100, lette da un membro con le regole | 15 | 57 |
| un modulo pubblico | 9 | 43 |
| salvare una casella | 33 | 142 |
| inviare il modulo pubblico | 25 | 108 |
| controllo dell'import di tutte le persone | 14 | 66 |

**Cosa se ne ricava.**
- Tutto è dentro i requisiti R5–R7. Le regole costano poco: un membro che legge con le regole (15 ms) non va più piano dell'admin (17 ms).
- C'è un **costo fisso**: ogni richiesta legge le tabelle che servono e calcola in memoria (lo dice il disegno di REGISTRY, [anagrafiche-architettura.md](anagrafiche-architettura.md)). Una persona sola costa quanto la tabella intera: 10 ms reale, 46 ms stress. Cresce in modo lineare con le persone.
- **Salvare una casella** costa di più (33 ms reale, 142 ms stress) perché rilegge la tabella prima e dopo la modifica. È il primo punto da guardare se le tabelle crescono molto.

**Corretto: l'import.** Per ogni riga del file l'import cercava il record con la stessa chiave in tutti i record (e il record collegato per nome in tutta la tabella collegata): il lavoro cresceva come righe × record, 48 ms per 700 righe e 794 ms per 3.500. Ora l'indice delle chiavi e dei nomi si fa una volta (`importCsv` in `records.service.ts`): 14 e 66 ms, con gli stessi risultati (le prove dell'import passano).

**Nel browser** (la tabella di persone vera di sviluppo, 642 righe e 67 campi, a 1440 px, **in modalità sviluppo**, che è 2–3 volte più lenta del sito compilato, §7):
- aprire la tabella: due blocchi di 83 e 119 ms, la prima volta (compreso il caricamento della griglia);
- scrivere nella ricerca: un blocco di 84 ms;
- saltare di 900 pixel alla volta in verticale e di 500 in orizzontale: blocchi da 63 a 111 ms. È più duro di uno scorrimento vero (ogni salto disegna righe tutte nuove). La griglia disegna solo le colonne in vista (12 su 67).

Non misurati: il sito compilato per la produzione su REGISTRY, il telefono, il salvataggio di una casella nel browser (avrebbe cambiato i dati veri).

**Da sapere sulla baseline.** La corsa reale crea l'utente «membro» delle prove di REGISTRY, che resta nell'elenco degli utenti della corsa stress (`core: users` allo stress lo comprende). La baseline è registrata così: si confronta solo lanciando le due taglie in fila.

