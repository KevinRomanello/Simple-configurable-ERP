# Avvio: dal computer vuoto all'app funzionante

Tempo: circa 15 minuti, quasi tutti per il primo scaricamento di Docker. Ogni comando di questa guida è stato provato sul progetto.

**Per avviare e provare tutto serve solo Docker.** Node e pnpm sul tuo computer servono soltanto se vuoi lavorare sul codice fuori dai contenitori (parte 5).

## 0. Cosa serve

| Cosa                                                                           | Perché                                                     | Come controllare                                                   |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------ |
| **Docker Desktop** (Mac, Windows) o Docker Engine con Compose v2 (Linux) | fa girare database, API e sito senza installare nient'altro | `docker --version` e `docker compose version`                  |
| **Docker aperto**                                                        | il programma deve essere in esecuzione, non solo installato | l'icona della balena nella barra deve essere ferma, non "starting" |
| **Git**                                                                  | per scaricare il progetto                                   | `git --version`                                                  |
| Porte libere **3000**, **5173**, **5432**                    | API, sito, database                                         | se un'altra app le usa vedi "Problemi comuni"                      |
| Il file `fonti/Budget 26-27.xlsx`                                            | solo per caricare i dati reali (parte 2)                    | è nella cartella `fonti/`, che git ignora                       |

```bash
docker --version
```

```bash
docker compose version
```

## 1. Avviare il sistema

**Passo 1 — entra nella cartella del progetto.** Sostituisci il percorso con il tuo.

```bash
cd ~/Documents/Eagle/Simple-configurable-ERP
```

**Passo 2 — crea il file di configurazione locale.** `.env.example` contiene i valori di sviluppo (nome e password del database locale, segreto dei token, accesso di sviluppo); `.env` è la tua copia, ignorata da git. Si fa una volta sola.

Se avevi già un `.env` di prima dell'arrivo del login, **aggiungi il blocco `# --- Login ---`** di `.env.example` (`JWT_SECRET`, `PUBLIC_URL`, `ADMIN_EMAILS`, `DEV_LOGIN_EMAIL`, …): senza, l'API non parte e dice quale variabile manca. Lo stesso vale per le righe nuove del database (`APP_DB_PASSWORD`, `DATABASE_URL` con l'utente `erp_app`, `DATABASE_OWNER_URL`, `TRUST_PROXY`): copiale da `.env.example`, poi lancia `db:migrate` e `db:roles` (passo 4).

```bash
cp .env.example .env
```

**Passo 3 — avvia tutto.** `--build` costruisce l'immagine la prima volta (qualche minuto: scarica Node e installa le dipendenze). Il comando resta in primo piano e stampa i log: lascia aperto questo terminale.

```bash
docker compose up --build
```

È pronto quando nei log vedi, dal servizio `web`, `VITE ... ready` e, dal servizio `api`, righe `Server listening at http://...:3000`.

**Passo 4 — crea le tabelle.** Apri un **secondo terminale**, entra nella cartella e lancia le migrazioni. Il database appena nato è vuoto: questo comando applica i file SQL di `apps/api/drizzle/`. Si può rilanciare quante volte vuoi: non rifà ciò che è già fatto.

```bash
docker compose exec api pnpm db:migrate
```

Poi crea l'**utente del database dell'API**. Il programma si collega a PostgreSQL con un utente suo (`erp_app`), che può leggere e scrivere i dati ma non cambiare la struttura né riscrivere lo storico; le migrazioni invece le fa il proprietario (`erp`). Si lancia dopo le migrazioni e si può ripetere (serve anche a cambiare la password):

```bash
docker compose exec api pnpm db:roles
```

**Passo 5 — inserisci i dati di base** (la stagione 2026-2027, le sei aree, il "Team's fund"). Anche questo si può ripetere senza danni.

```bash
docker compose exec api pnpm db:seed
```

**Passo 6 — apri l'app.**

- Il sito: [http://localhost:5173](http://localhost:5173)
- Controllo di salute dell'API: [http://localhost:3000/api/health](http://localhost:3000/api/health) deve rispondere `{"ok":true,"db":true}`

La prima schermata è **Sign in**. In sviluppo non serve Google: premi **Sign in as developer** (entri come `dev@localhost.test`, che è admin perché sta in `ADMIN_EMAILS`). Poi vedi le sei aree, ma vuote. Se apri il sito **prima** dei passi 4 e 5 vedrai errori: è normale, le tabelle non esistono ancora.

**Apri sempre `http://localhost:5173`** (non `127.0.0.1`): è l'indirizzo scritto in `PUBLIC_URL`, e l'API rifiuta le scritture che arrivano da un altro indirizzo.

## 2. Caricare il foglio reale (facoltativo)

Carica nel database tutto ciò che c'è in `fonti/Budget 26-27.xlsx`: progetti, voci, fondi, fornitori, BANK. Il file viene montato nel contenitore in sola lettura. Finisce nella **stagione di oggi**: il comando scrive su quale (`Loading into the season 2026-2027`).

```bash
docker compose run --rm -v "$PWD/fonti:/app/fonti:ro" api pnpm --filter @erp/import-xlsx load
```

Se la stagione ha già dei progetti il comando si rifiuta (`The season 2026-2027 already has N projects`) per non cancellare niente. Per **sostituire** i dati di quella stagione con quelli del foglio (i fornitori che ci sono si riusano, non si cancellano: sono di tutte le stagioni):

```bash
docker compose run --rm -v "$PWD/fonti:/app/fonti:ro" api pnpm --filter @erp/import-xlsx load -- --replace
```

Su Windows PowerShell scrivi `${PWD}` al posto di `$PWD`.

**Il foglio di un'altra stagione.** Prima crea la stagione in **Settings › Seasons and cars** (New season: l'anno di settembre in cui parte e la macchina), poi dai al comando il suo nome e il file. Una stagione appena creata ha già i progetti copiati dalla più recente, quindi serve `--replace`:

```bash
docker compose run --rm -v "$PWD/fonti:/app/fonti:ro" api pnpm --filter @erp/import-xlsx load -- --replace --season=2025-2026 "/app/fonti/Budget 25-26.xlsx"
```

Il nome del file dopo `/app/fonti/` deve essere identico a quello nella cartella `fonti/`. La verifica qui sotto confronta solo il foglio 2026-27 con la stagione di oggi.

**Verifica che i numeri siano giusti.** Questo comando rilegge i dati dal database, li fa calcolare dal motore e li confronta, uno per uno, con i valori che il foglio Google aveva salvato (1.995 confronti). Deve finire con `All checks match.`

```bash
docker compose run --rm -v "$PWD/fonti:/app/fonti:ro" api pnpm reconcile -- --db
```

## 3. Un giro in cinque minuti

0. **In basso a sinistra** vedi chi sei e il tuo ruolo (admin, user o viewer); il pulsante accanto è l'uscita. Nel gruppo **Admin** del menu ci sono **Users** (ruoli e aree dei capi area, solo admin), **Settings** (per tutti il tema chiaro o scuro; tutto il resto per l'admin; per i capi area categorie, unità, posti e tipi dell'inventario) e **History** (chi ha cambiato cosa, per admin e capi area).
1. **MT + DMT** (menu a sinistra): vedi i progetti con le loro voci. Clicca una cella per modificarla (le celle grigie a destra sono calcolate, non si toccano). Cambia la quantità di una voce e guarda cambiare subito netto, IVA e totali.
2. **Triangolo arancione** accanto a una voce: manca il tipo di sponsor o l'aliquota IVA, quindi l'IVA non è ancora contata.
3. **New project** (in alto) e **Add item** (in fondo a ogni progetto): nuovi progetti e nuove voci; sono pulsanti gialli che aprono un modulo con tutte le caselle (per le voci si sceglie se compilare EXPECTED, ACTUAL o tutte e due). Il cestino in fondo alla riga elimina.
4. **CASH FROM**: gli sponsor (bottone **New sponsor**, soldi e data di ogni fase nella riga), saldo residuo dei fondi (rosso se negativo).
5. **CASH FLOW**: il saldo BANK e gli ingressi; "Left value" è ciò che resta dopo le spese del team.
6. Nel gruppo **Views**: **GANTT** (schede EXPECTED e ACTUAL), **ANALYSES** (schede CASH FROM, BOUGHT FROM e CATEGORY) e **TOTAL** (schede SEASON, YEAR e CAR, ognuna con la sua scelta, le entrate e il confronto fra due: [stagioni-anni-fiscali-e-macchine.md](stagioni-anni-fiscali-e-macchine.md), §3bis). Sono viste di sola lettura, sempre ricalcolate dai dati; ogni scheda ha il suo indirizzo, quello della pagina del foglio.
7. **Inventory** (menu a sinistra): **INVENTORY** è l'elenco (con le immagini), **PENDING** gli acquisti del budget non ancora arrivati ("Receive" li mette sullo scaffale), **COMPONENTS** le cose che facciamo noi con distinta e costo nel tempo, **INVENTORY STATS** le statistiche. Nel budget, una clessidra accanto a una voce vuol dire "comprata, non ancora arrivata". Per avere qualcosa da guardare subito: `docker compose exec api pnpm db:seed-demo` aggiunge articoli **inventati** (si tolgono con `pnpm db:seed-demo -- --remove`); vedi [inventario.md](inventario.md).
8. Se il tuo sistema è in modalità scura, il sito è scuro; in chiara è chiaro (i colori vengono da Figma).

## 4. Comandi di ogni giorno

| Cosa vuoi fare                                                | Comando                                                    |
| ------------------------------------------------------------- | ---------------------------------------------------------- |
| Fermare tutto (i dati restano)                                | `docker compose down`                                    |
| Riavviare in sottofondo                                       | `docker compose up -d`                                   |
| Vedere lo stato                                               | `docker compose ps`                                      |
| Leggere i log in diretta                                      | `docker compose logs -f api` (oppure `web`, `db`)    |
| Lanciare i test                                               | quattro comandi, vedi sotto la tabella                     |
| Aprire il database a mano                                     | `docker compose exec db psql -U erp -d erp`              |
| Dopo aver cambiato `package.json` o aggiunto una dipendenza | `docker compose up --build -d`                           |
| **Cancellare anche il database** e ripartire da zero    | `docker compose down -v`, poi di nuovo i passi 3-5 (e 2) |

**I test, uno per pacchetto.** Ognuno va lanciato nel contenitore che ha quel codice condiviso con il tuo computer (così provi sempre la versione che stai scrivendo):

```bash
docker compose exec api pnpm --filter @erp/calc test
```

```bash
docker compose exec api pnpm --filter @erp/api test
```

```bash
docker compose exec web pnpm --filter @erp/web test
```

```bash
docker compose exec api pnpm --filter @erp/import-xlsx test
```

Risultati attesi: 303 (motore), 744 (motore delle anagrafiche, `packages/registry`), 716 (API, più 3 saltati: quelli del benchmark, che gira solo se lo si chiede, [prestazioni.md](prestazioni.md). Il confronto fra i ponti del server e quelli del sito nel contenitore legge la copia del sito presa quando l'immagine è stata costruita, perché il contenitore monta solo il server: dopo un ponte nuovo nel sito, ricostruisci con `docker compose up --build`), 354 (sito, più 1 che si salta senza il foglio vero del registro di cassa in `fonti/`: nel contenitore non c'è, dal Mac sì), 4 (importer; 5 se `fonti/` è nel contenitore: il test del rendiconto contro il foglio vero). I test dell'API usano un database a parte, `erp_test`, ricreato a ogni esecuzione: i tuoi dati di sviluppo non si toccano. Se hai pnpm sul computer (parte 5), `pnpm test` li lancia tutti insieme.

**Quanto codice toccano le prove**: `pnpm coverage` (dal Mac, con `DATABASE_OWNER_URL` come sotto; nei contenitori dopo `docker compose up -d --build`, perché il pacchetto della misura è nuovo). Stampa righe e rami di ogni pacchetto e si ferma sotto la soglia ([collaudo.md](collaudo.md), «Quanto coprono le prove»).

**Quanto sono buone le prove** (la *mutation testing*, Stryker, solo sui due motori): `pnpm mutation` dal Mac. Qualche minuto per motore; le volte dopo riprova solo ciò che è cambiato. Il rapporto, modifica per modifica, è in `packages/<motore>/reports/mutation/index.html` ([collaudo.md](collaudo.md), «Quanto sono buone le prove»).

**Le prove nel browser** (Playwright, `apps/e2e`) girano dal Mac, non nei contenitori: servono Node e pnpm sul computer, e il database di Docker acceso. La prima volta, i browser delle prove (Chromium, Firefox, WebKit; circa 300 MB):

```bash
pnpm --filter @erp/e2e exec playwright install chromium firefox webkit
```

Poi, con il proprietario del database preso dal tuo `.env` (lo stesso utente e la stessa password di `POSTGRES_USER` e `POSTGRES_PASSWORD`, ma `localhost` al posto di `db`):

```bash
DATABASE_OWNER_URL=postgres://UTENTE:PASSWORD@localhost:5432/erp pnpm --filter @erp/e2e e2e
```

Fanno partire da sole un'API (porta 3100) e un sito (porta 5174) su un database tutto loro, `erp_e2e`, ricreato a ogni corsa: i dati di sviluppo e i contenitori accesi non si toccano. Risultato atteso: 29 prove passate (Chrome, Firefox, Safari, un telefono), in circa 2 minuti.

Dentro `psql` (il terminale del database) servono pochi comandi: `\dt` elenca le tabelle, `select * from fund;` mostra i fondi, `\q` esce.

**Cambiare la struttura del database.** Modifichi il file dello schema del proprietario della tabella (`apps/api/src/db/schema/budget.ts`, `platform.ts`, `inventory.ts`…: [moduli-architettura.md](moduli-architettura.md), §6), poi generi il file SQL della modifica e lo applichi:

```bash
docker compose exec api pnpm db:generate
```

```bash
docker compose exec api pnpm db:migrate
```

Il file nuovo compare in `apps/api/drizzle/`: va committato insieme allo schema.

**Quali modifiche al codice si vedono subito?** Dipende dal contenitore: ognuno vede solo le cartelle che gli sono *condivise* con il tuo computer; di tutte le altre ha la copia fatta quando è stata costruita l'immagine.

| Contenitore | Cartelle condivise (si aggiornano subito)                                                |
| ----------- | ---------------------------------------------------------------------------------------- |
| `api`     | `apps/api/src`, `apps/api/drizzle`, `packages/calc/src`, `tools/import-xlsx/src` |
| `web`     | `apps/web/src`, `apps/web/index.html`, `packages/calc/src`                         |

Nell'`api` il server si riavvia da solo quando salvi; nel `web` il sito si aggiorna da solo. Per tutto il resto (dipendenze, `Dockerfile`, `docker-compose.yml`, configurazioni) serve `docker compose up --build -d`. (Questo è lo sviluppo: le immagini del server si fanno con `Dockerfile.prod` e il workflow di GitHub, vedi [rilascio.md](rilascio.md).)

## 5. Lavorare sul codice fuori da Docker (facoltativo)

Serve quando vuoi gli strumenti dell'editor (suggerimenti, tipi) o lanciare i comandi senza passare da Docker.

1. Installa **Node 24 o più recente**.
2. Installa pnpm alla versione del progetto. (Il `corepack` incluso in alcune versioni di Node ha un bug di verifica delle firme: usa npm.)

```bash
npm install -g pnpm@12.29.0
```

3. Installa le dipendenze del progetto.

```bash
pnpm install
```

4. Il database deve essere acceso (`docker compose up -d db`). Il file `.env` punta già a `localhost:5432`.

Comandi utili, tutti dalla cartella principale:

| Comando                                                  | Cosa fa                                             |
| -------------------------------------------------------- | --------------------------------------------------- |
| `pnpm test`                                            | tutti i test (motore, API, importer, formattazione) |
| `pnpm typecheck`                                       | controlla i tipi di tutto il codice                 |
| `pnpm db:migrate`, `pnpm db:roles`, `pnpm db:seed` | come nei passi 4 e 5, ma da fuori                   |
| `pnpm reconcile -- --db`                               | la riconciliazione con il foglio, senza Docker      |
| `pnpm --filter @erp/import-xlsx load`                  | il caricamento del foglio, senza Docker             |

Se avvii l'API o il sito anche fuori da Docker mentre i contenitori sono accesi, le porte 3000 e 5173 si scontrano: ferma prima il servizio con `docker compose stop api` (o `web`).

## Problemi comuni

**Nei log dell'API o del sito compare `WARNING - the dependencies changed since this image was built`**: qualcuno ha cambiato le dipendenze (`pnpm-lock.yaml`) dopo che le immagini sono state costruite, e nei contenitori mancano i pacchetti nuovi. Lancia `docker compose up -d --build`. I file di configurazione (`vitest.config.ts`, `tsconfig.json`, `vite.config.ts`) invece sono montati dal computer come le cartelle `src`: valgono subito.

**Prima di un commit**, oltre alle prove: `pnpm lint` (il linter, [tecnologie.md](tecnologie.md)) e `pnpm typecheck`.


| Cosa vedi                                                                                                                 | Perché                                                                                                                                                                                                                                                                                                                                                                                                 | Cosa fare                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Cannot connect to the Docker daemon`                                                                                   | Docker non è aperto                                                                                                                                                                                                                                                                                                                                                                                    | apri Docker Desktop e aspetta che sia pronto                                                                                                                                                                                                                                                                                                                                                     |
| `failed to connect to the docker API at unix:///…/docker.sock` (o `Cannot connect to the Docker daemon`)             | il programma che fa girare Docker (**Docker Desktop**; sul tuo Mac era OrbStack fino al 26 ottobre 2026) è **fermo**: nessun `docker compose` può partire. Chiudere il programma (non solo la finestra) ferma Docker e quindi anche il progetto; i tre servizi hanno `restart: unless-stopped`, per cui **ripartono da soli** appena Docker riparte (i dati restano nel volume) | aprilo, aspetta che sia pronto e rilancia `docker compose up -d`. In Docker Desktop, *Settings → General → Start Docker Desktop when you sign in* lo accende da solo all'accesso. Se il database risulta **vuoto** o **diverso da come l'avevi lasciato** (`relation "fund" does not exist`, l'health dice `db: false`, dati vecchi), guarda "Due motori Docker" qui sotto |
| `port is already allocated` (3000, 5173 o 5432)                                                                         | un altro programma usa la porta (spesso un PostgreSQL installato sul computer)                                                                                                                                                                                                                                                                                                                          | ferma quel programma, oppure cambia il numero a sinistra dei due punti in `docker-compose.yml`                                                                                                                                                                                                                                                                                                 |
| Il sito dice `API or DB not reachable`, o ci sono errori 500                                                            | tabelle non create, oppure API non partita                                                                                                                                                                                                                                                                                                                                                              | passi 4 e 5; poi `docker compose logs api`                                                                                                                                                                                                                                                                                                                                                     |
| `password authentication failed for user "erp_app"`, o l'health dice `db: false` dopo un aggiornamento                | manca l'utente del database dell'API (o la password nel `.env` non è quella usata)                                                                                                                                                                                                                                                                                                                   | `docker compose exec api pnpm db:migrate` e poi `docker compose exec api pnpm db:roles`                                                                                                                                                                                                                                                                                                      |
| `permission denied for table …`                                                                                        | l'API sta provando a fare ciò che il suo utente non può (cambiare la struttura, scrivere lo storico)                                                                                                                                                                                                                                                                                                  | è un errore nel codice o in una migrazione: la struttura si cambia solo da migrazione, con il proprietario                                                                                                                                                                                                                                                                                      |
| `Too many requests: wait a minute and try again` (429)                                                                  | troppe richieste dallo stesso indirizzo (10 al minuto per l'accesso)                                                                                                                                                                                                                                                                                                                                    | aspetta un minuto                                                                                                                                                                                                                                                                                                                                                                                |
| `relation "..." does not exist`                                                                                         | le migrazioni non sono state applicate                                                                                                                                                                                                                                                                                                                                                                  | `docker compose exec api pnpm db:migrate`                                                                                                                                                                                                                                                                                                                                                      |
| `Only roles with the SUPERUSER attribute may change the SUPERUSER attribute` oppure `permission denied to alter role` (da `db:roles`, in produzione `setup` esce con errore) | l'utente dell'API esiste già e il proprietario non è superutente: [ruolo-database-setup.md](ruolo-database-setup.md) (§7: la soluzione scelta, il proprietario superutente) |
| `Current season not found: run pnpm db:seed`                                                                            | mancano i dati di base                                                                                                                                                                                                                                                                                                                                                                                  | `docker compose exec api pnpm db:seed`                                                                                                                                                                                                                                                                                                                                                         |
| `The season … already has N projects`                                                                                  | il caricamento non cancella senza permesso                                                                                                                                                                                                                                                                                                                                                              | aggiungi `-- --replace` (cancella e ricarica quella stagione)                                                                                                                                                                                                                                                                                                                                  |
| `Season "2025-2026" not found`                                                                                          | la stagione di `--season=` non esiste                                                                                                                                                                                                                                                                                                                                                                 | creala prima in Settings › Seasons and cars                                                                                                                                                                                                                                                                                                                                                     |
| `ENOENT ... Budget 26-27.xlsx`                                                                                          | il file non c'è o non è stato montato                                                                                                                                                                                                                                                                                                                                                                 | controlla che sia in `fonti/` e di aver messo `-v "$PWD/fonti:/app/fonti:ro"`                                                                                                                                                                                                                                                                                                                |
| `Cannot find matching keyid` lanciando `corepack`                                                                     | bug del corepack di alcune versioni di Node                                                                                                                                                                                                                                                                                                                                                             | `npm install -g pnpm@12.29.0` e non usare corepack                                                                                                                                                                                                                                                                                                                                             |
| Il sito non trova un pacchetto appena aggiunto, o l'API dice `Cannot find package '@fastify/cookie'`                    | l'immagine è vecchia                                                                                                                                                                                                                                                                                                                                                                                   | `docker compose up --build -d`                                                                                                                                                                                                                                                                                                                                                                 |
| Il sito dice `Failed to resolve import "exceljs"` (o `jspdf`, `jspdf-autotable`, `qrcode-generator`, `jsbarcode`) quando si preme **Download** o si apre un codice delle anagrafiche | l'immagine del sito è vecchia: le librerie del download e dei codici QR e a barre sono state aggiunte dopo ([download.md](download.md), [anagrafiche.md](anagrafiche.md))                                                                                                                                                                                                                                                                                           | `docker compose up --build -d`                                                                                                                                                                                                                                                                                                                                                                 |
| L'API non parte e cita `JWT_SECRET` o `PUBLIC_URL`                                                                    | il `.env` non ha il blocco Login                                                                                                                                                                                                                                                                                                                                                                      | copia il blocco `# --- Login ---` da `.env.example`                                                                                                                                                                                                                                                                                                                                          |
| Si vede sempre la pagina **Sign in**                                                                                | token scaduto (24 ore), persona disattivata o cookie cancellato                                                                                                                                                                                                                                                                                                                                         | rientra; se ti hanno disattivato, un altro admin ti riattiva da **Users** (l'ultimo admin non si può disattivare)                                                                                                                                                                                                                                                                         |
| `Cross-site request refused` quando si salva                                                                            | hai aperto il sito da un indirizzo diverso da `PUBLIC_URL` (per esempio `127.0.0.1`)                                                                                                                                                                                                                                                                                                                | apri `http://localhost:5173`, oppure cambia `PUBLIC_URL`                                                                                                                                                                                                                                                                                                                                     |
| `You cannot change this area` / `Only an admin can do this`                                                           | il tuo ruolo non lo permette (è il server a decidere)                                                                                                                                                                                                                                                                                                                                                  | un admin ti cambia ruolo o aree dalla pagina **Users**                                                                                                                                                                                                                                                                                                                                     |
| Cambio un file e non succede niente, o un test usa codice vecchio                                                         | quel contenitore non condivide quella cartella (ha la copia dell'ultima costruzione)                                                                                                                                                                                                                                                                                                                    | vedi "Quali modifiche al codice si vedono subito?" e lancia il test nel contenitore giusto                                                                                                                                                                                                                                                                                                       |
| I test dell'API falliscono su `erp_test`                                                                                | il database non è acceso o non è "healthy"                                                                                                                                                                                                                                                                                                                                                            | `docker compose ps`; aspetta che `db` sia `healthy`                                                                                                                                                                                                                                                                                                                                        |
| Dopo le prove i dati sono sporchi                                                                                         | hai modificato dati d'esempio                                                                                                                                                                                                                                                                                                                                                                           | ricarica il foglio con `-- --replace`                                                                                                                                                                                                                                                                                                                                                          |

## Due motori Docker sullo stesso computer: due database

Se sul computer ci sono **due programmi che fanno girare Docker** (per esempio OrbStack e Docker Desktop), ognuno ha il **suo** elenco di contenitori e di volumi, anche con lo stesso nome (`erp_db-data`). Il comando `docker` parla con quello scelto dal "contesto":

```bash
docker context ls
```

```bash
docker context use desktop-linux
```

(`desktop-linux` è Docker Desktop, `orbstack` è OrbStack; quello con l'asterisco è in uso.) Aprire il progetto con il motore sbagliato dà l'impressione che i dati siano spariti o tornati indietro, ma sono nell'altro motore. È il motivo più probabile del "reset del database" del 22 ottobre 2026, quando i dati sembravano tornati indietro di un giorno.

**Dal 26 ottobre 2026 si usa Docker Desktop** (contesto `desktop-linux`), anche sul Mac di sviluppo. I dati sono stati portati da OrbStack con una copia e un ripristino (nessun dato è stato cancellato):

- il database `erp` di Docker Desktop è quello di OrbStack, il più recente (fino al 23 ottobre);
- il database che Docker Desktop aveva già (storico fino al 21 ottobre; unica cosa in più: il componente «scocca» con due parti) è stato **solo rinominato**, `erp_old_2026_10_21`, e sta nello stesso volume: per guardarlo `docker compose exec db psql -U erp -d erp_old_2026_10_21`, per eliminarlo `docker compose exec db psql -U erp -d postgres -c "drop database erp_old_2026_10_21"`;
- il volume di OrbStack è intatto (OrbStack è stato solo fermato): si può togliere quando si è sicuri.

## Copia di sicurezza dei dati di sviluppo

I dati (budget, sponsor, inventario) stanno in un volume di Docker: **se si azzera** (`docker compose down -v`, un "reset" di Docker, una reinstallazione) **si perdono**. Per non perdere il lavoro, una copia prima di ogni prova rischiosa e una ogni tanto:

```bash
docker compose exec -T db pg_dump -U erp -d erp -Fc > copia-erp.dump
```

Per rimetterla in un database **vuoto** (per esempio dopo un azzeramento), con i contenitori accesi:

```bash
docker compose exec -T db pg_restore -U erp -d erp --no-owner < copia-erp.dump
```

```bash
pnpm db:migrate
```

```bash
pnpm db:roles
```

L'ultimo comando ricrea l'utente dell'API e i suoi permessi (gli errori sui permessi di `erp_app` durante il ripristino sono normali: non esisteva ancora). Tieni la copia fuori dal repository (i dati sono reali). In produzione le copie sono un'altra cosa: [produzione.md](produzione.md).

## Provare i ruoli

Gli utenti nascono al primo accesso come `viewer`. Per vedere l'app con gli altri ruoli, con un solo browser:

1. Esci e rientra con un'altra email di sviluppo: `DEV_LOGIN_EMAIL=altra@localhost.test docker compose up -d api`, poi **Sign in as developer** (nasce `viewer`: tutto in sola lettura, nessun gruppo Admin).
2. Torna admin: `docker compose up -d api` (senza la variabile; vale il `.env`), entra, apri **Users** e dai a quella persona il ruolo `pm` e qualche area.
3. Rientra con quell'email: ora può modificare solo quelle aree, gestire i fornitori e leggere lo storico.

Per togliere gli utenti di prova: `docker compose exec db psql -U erp -d erp -c "delete from app_user where email = 'altra@localhost.test'"`.

## Accesso con Google vero

Non serve in sviluppo. Quando il Workspace avrà un client OAuth: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_ALLOWED_DOMAIN` nel `.env` (e, se vuoi, togli `DEV_LOGIN_EMAIL`); i passi su Google Cloud sono in [accesso-e-storico.md](accesso-e-storico.md#cosa-serve-su-google-lo-fa-chi-amministra-il-workspace).

## Sicurezza

Le porte sono pubblicate solo su `127.0.0.1`: l'app si raggiunge dal tuo computer e da nessun altro. C'è il login (Google; in sviluppo l'accesso "Sign in as developer"), un token di 24 ore e i ruoli applicati nel server, ma **non esporre le porte su una rete** finché non c'è la configurazione di produzione con HTTPS e backup ([produzione.md](produzione.md)). La password del database e il `JWT_SECRET` nel `.env.example` sono valori di sviluppo, pubblici: da non riusare altrove.
