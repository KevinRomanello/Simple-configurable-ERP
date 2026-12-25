# Accesso, ruoli e storico delle modifiche

**Stato: implementato e provato** (20 ottobre 2026), tranne il collegamento a Google vero, che aspetta le credenziali del Workspace (vedi §9). **Dal 27 ottobre 2026 c'è anche un secondo modo di entrare, quello in uso al deploy: il proxy di accesso dell'organizzazione mette la mail nell'header `X-Email` e l'app si fida di quella (§12); quando è attivo, Google non serve.** Nasce dalle risposte del 20 ottobre: login solo con Google (account del team), un JWT di 24 ore al posto delle sessioni nel database, tre ruoli (`admin`, `pm`, `viewer`) con il `pm` legato alle aree, storico delle modifiche in una tabella, deploy da decidere dopo.

## 1. Le scelte, in breve

| Tema | Scelta |
| --- | --- |
| Come si entra | **dietro il proxy dell'organizzazione**: l'header `X-Email` (§12, il modo del deploy); oppure **Google**, solo account del dominio del team (§2). Niente password nostre |
| Cosa dice "sei dentro" | un **JWT** firmato, valido **24 ore**, in un cookie `HttpOnly`; **nessuna tabella di sessioni** |
| Ruoli | `admin` (il tesoriere), `pm` (per **area**; nel sito si chiama **«User»**, il valore tecnico resta `pm`) e `viewer`. Due cose non sono ruoli ma **spunte di un pm**, che l'admin mette da Users: **«Treasury»** (i soldi del team, [registro-di-cassa.md](registro-di-cassa.md)) e **«Sponsors»** (chi tiene gli sponsor: non è uno sponsor, gestisce i loro fondi) |
| Primo accesso | chi ha un account del team entra da solo come **`viewer`**; un admin lo promuove |
| Fondi e contratti (CASH FROM) | **`admin` e i `pm` con la spunta Sponsors** |
| Il registro di cassa, il BANK di CASH FLOW e il **segnare un inflow come ricevuto** | **`admin` e i `pm` con la spunta Treasury** |
| **Aggiungere e cancellare** gli inflow di CASH FLOW (20 novembre 2026: tra gli inflow ci sono anche gli sponsor) | **`admin` e i `pm` con la spunta Treasury o con la spunta Sponsors**; chi ha solo Sponsors non cancella un inflow **già ricevuto** (è legato al registro) |
| Impostazioni (categorie, aliquote, unità, posti, interruttori del calcolo: pagina Settings) | **solo `admin`**; il riquadro **Item types** (tipi dell'inventario e loro parametri) anche `pm`, come il resto dell'inventario |
| Fornitori | `admin` e `pm` possono aggiungerli (e toglierli, se non usati) |
| Storico | **tabella** `audit_log` scritta da **trigger** del database; lo vedono `admin` e `pm` (le righe delle anagrafiche, dei token e di `role_sync` solo gli admin, §8.3) |
| Servizi (n8n, il bot, il sito) | un **token**: `Authorization: Bearer <chiave>`, agisce come l'utente per cui è fatto (§13) |
| Ruoli presi dalle anagrafiche | facoltativo: con il collegamento acceso, ruolo, aree, spunte e «attivo» vengono dal REGISTRY e la pagina Users li mostra in sola lettura (§14) |
| Deploy | da decidere dopo ([produzione.md](produzione.md)) |

## 2. Login con Google

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant G as Google
  B->>A: GET /api/auth/login
  A-->>B: redirect a Google (state + PKCE) e cookie erp_login (10 min)
  B->>G: la persona sceglie l'account del team
  G-->>B: redirect a /api/auth/callback?code&state
  B->>A: GET /api/auth/callback
  A->>G: scambia il code con l'ID token (segreto del client + verifier PKCE)
  G-->>A: ID token firmato
  A->>A: controlla firma, destinatario, scadenza, email verificata, dominio
  A->>A: trova o crea l'utente (nuovo = viewer)
  A-->>B: cookie erp_token (JWT 24 h) + redirect a /
```

1. L'API manda la persona a Google con un valore casuale (`state`, contro i falsi callback) e una prova crittografica (PKCE, contro l'intercettazione del codice). Li ricorda in un cookie breve firmato (`erp_login`, 10 minuti).
2. Google autentica e rimanda alla nostra pagina con un `code` monouso.
3. L'API, **da server a server**, scambia il `code` con un ID token firmato (email, nome, dominio `hd`).
4. L'API verifica la firma con le chiavi pubbliche di Google, che il token sia destinato a noi (`aud`), emesso da Google (`iss`), non scaduto, con email verificata e **del dominio del team**. Il controllo del dominio è nel server (il parametro `hd` mandato a Google è solo un suggerimento grafico): contano sia `hd` sia il dominio dell'email.
5. Trova l'utente per email (senza distinzione di maiuscole) o lo crea come `viewer`. Se è disattivato, rifiuta.
6. Emette il **JWT di sessione**: algoritmo HS256 firmato con `JWT_SECRET`, `sub` = id dell'utente, scadenza 24 ore. Va al browser in un cookie `erp_token`: `HttpOnly` (JavaScript non lo legge), `SameSite=Lax`, `Path=/api`, `Secure` quando `PUBLIC_URL` è https.

Se qualcosa va storto (annullato, scaduto, dominio sbagliato, account disattivato) la persona torna sulla pagina di accesso con **una parola** nell'indirizzo (`/?login_error=cancelled|expired|domain|deactivated|failed`), che è il sito a tradurre in un messaggio. Mai testo preso dall'indirizzo o da Google: un link costruito non può far scrivere frasi a piacere nella nostra pagina (parola sconosciuta = messaggio generico). Il dettaglio dell'errore va nei log del server.

### Il JWT porta solo l'id, non il ruolo

Ruolo, aree e stato "attivo" si **rileggono dal database a ogni richiesta** (una query, trascurabile per poche decine di persone). Quindi cambiare un ruolo o **disattivare una persona vale subito**, anche se il suo token è ancora valido: nessun bisogno di una tabella di sessioni per questo.

### Revocare un accesso

| Cosa vuoi | Come | Effetto |
| --- | --- | --- |
| Togliere una persona | pagina **Users** → "Active" no | **dalla richiesta successiva** |
| Togliere tutti (sospetta fuga del segreto) | cambiare `JWT_SECRET` e riavviare l'API | tutti rifanno il login |
| Niente | aspettare | il token scade da solo dopo 24 ore |
| Uscire da questo browser | pulsante di uscita in basso a sinistra | cancella il cookie; il token in sé non è revocabile, perché non è salvato da nessuna parte |

È il compromesso scelto rispetto alle sessioni: **un singolo token non si può revocare da solo**; si disattiva la persona. Per un'app interna con poche persone fidate è sufficiente.

## 3. Come si protegge l'API

- Un controllo comune (`addAuthHook`, in `platform/auth/auth.routes.ts`) gira prima di ogni rotta: tutto `/api/*` richiede un token valido di un utente attivo, tranne `/api/health` e `/api/auth/{config,login,callback,dev-login,logout}`. Altrimenti: **401**. I moduli e le viste pubbliche delle anagrafiche (`/api/registry/public/*`) sono aperti a tutti: chi è entrato è riconosciuto lo stesso (un modulo per i membri lo vuole), gli altri vanno avanti come nessuno; il servizio decide (anagrafiche.md, §8). Quello che vi si manda conta in un limite di richieste a parte, stretto (20 al minuto per indirizzo).
- **`getCurrentUser()` resta senza argomenti**: l'utente della richiesta viene messo in un contesto asincrono di Node (`AsyncLocalStorage`, `auth.context.ts`) dal controllo comune, e la funzione lo legge da lì. I servizi non sono cambiati.
- **I permessi si applicano nel server**, nei servizi, prima di ogni scrittura. L'interfaccia nasconde i comandi a chi non può usarli, ma è una comodità: i test provano che il server rifiuta (**403**) anche se qualcuno chiama l'API a mano.
- **CSRF** (un altro sito che manda richieste a nome tuo): `SameSite=Lax` blocca i cookie nelle richieste cross-site di scrittura; in più, una richiesta che modifica dati con intestazione `Origin` è accettata solo se l'`Origin` è l'indirizzo pubblico (`PUBLIC_URL`) o l'host a cui è stata indirizzata la richiesta. *Si confronta con `PUBLIC_URL` e non solo con `Host` perché un proxy davanti all'API (quello di sviluppo di Vite, nginx…) riscrive `Host`: è un problema reale incontrato provando l'app nel browser, ora coperto da un test.* Le richieste senza `Origin` (curl, script) passano: senza un browser un altro sito non può usare i tuoi cookie.
- **Intestazioni di sicurezza e niente cache** (`core/security.ts`, `@fastify/helmet`): CSP `default-src 'none'` e `frame-ancestors 'none'` (l'API risponde solo JSON o redirect), `nosniff`, `X-Frame-Options`, `Referrer-Policy`, HSTS; `Cache-Control: no-store` su ogni risposta.
- **Limite di richieste** per indirizzo (`@fastify/rate-limit`, in memoria): 1.200 al minuto su tutta l'API e **10 al minuto** sulle rotte di accesso (`login`, `callback`, `dev-login`, con contatore a parte); `/api/health` escluso. Superato: **429**. Dietro un proxy tutti arrivano con l'indirizzo del proxy: con `TRUST_PROXY=true` si usa `X-Forwarded-For`, **solo se l'API è raggiungibile unicamente dal proxy** (altrimenti l'intestazione si può inventare e il limite si aggira; un test lo prova).
- **Utente del database dell'API limitato** (vedi §8.2): chi ruba le credenziali dell'API non può cambiare la struttura né riscrivere lo storico.
- Il sito: `GET /api/me` dice chi sei e cosa puoi fare (`permissions`) e se dal telefono si può modificare (`editOnPhone`, l'interruttore degli admin: [impostazioni.md](impostazioni.md), §2); se risponde 401 mostra la pagina di accesso. Un 401 in qualunque momento (token scaduto, persona disattivata) riporta lì.

## 4. Sviluppo senza Google

In locale non servono credenziali Google. Con `DEV_LOGIN_EMAIL=dev@localhost.test` nel `.env` compare il pulsante **Sign in as developer**, che entra come quell'utente (admin, perché è anche in `ADMIN_EMAILS`). Senza la variabile l'endpoint `/api/auth/dev-login` non esiste (404). **Il server si rifiuta di avviarsi in produzione** (`NODE_ENV=production`) se la variabile è impostata, se `PUBLIC_URL` non è https o se mancano le tre variabili di Google. È un elemento temporaneo dichiarato in [hardcoded-registry.md](hardcoded-registry.md).

Per provare gli altri ruoli in locale: `DEV_LOGIN_EMAIL=altra@localhost.test docker compose up -d api`, esci, e di nuovo "Sign in as developer" (la nuova persona nasce `viewer`; da admin la promuovi dalla pagina Users). Poi `docker compose up -d api` senza la variabile torna al valore del `.env`.

## 5. Configurazione (variabili d'ambiente)

| Variabile | A cosa serve | In produzione |
| --- | --- | --- |
| `JWT_SECRET` | firma i token; **almeno 32 caratteri**; cambiarla disconnette tutti | valore lungo e casuale (`openssl rand -base64 48`) |
| `PUBLIC_URL` | l'indirizzo che le persone digitano; dove Google le rimanda; decide `Secure` dei cookie | **https** obbligatorio |
| `ADMIN_EMAILS` | email (separate da virgola) che sono sempre `admin`: il primo admin, e la via di rientro se tutti fossero stati retrocessi | le email dei tesorieri |
| `DEV_LOGIN_EMAIL` | accesso senza Google, solo sviluppo | **vietata** |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ALLOWED_DOMAIN` | accesso con Google e dominio ammesso | tutte e tre obbligatorie |
| `DATABASE_URL`, `APP_DB_PASSWORD` | l'utente del database **dell'API** (`erp_app`): legge e scrive i dati, nient'altro | password lunga e casuale; l'API non parte se è un superutente |
| `DATABASE_OWNER_URL` | il **proprietario** delle tabelle: migrazioni, seed e `pnpm db:roles`; l'API non lo usa mai | password lunga e casuale, solo per i rilasci |
| `TRUST_PROXY` | prendere l'indirizzo del visitatore da `X-Forwarded-For` (per il limite di richieste) | `true` solo dietro un proxy |

Le variabili sono lette e validate quando si costruisce l'API (`core/auth-config.ts`): una configurazione sbagliata ferma l'avvio con un messaggio chiaro, invece di fallire alla prima richiesta. I comandi che non avviano l'API (migrazioni, seed, importer) non ne hanno bisogno.

### Cosa serve su Google (lo fa chi amministra il Workspace)

1. In **Google Cloud Console**, un progetto dentro l'organizzazione del team.
2. *Schermata di consenso OAuth* di tipo **Interno**: solo gli account dell'organizzazione possono accedere. È la seconda barriera, dopo il controllo del dominio.
3. Un **ID client OAuth** di tipo "Applicazione web", con URI di reindirizzamento autorizzato `<PUBLIC_URL>/api/auth/callback` (in sviluppo `http://localhost:5173/api/auth/callback`).
4. Client ID e secret nel `.env` del server, mai nel repository.

Google accetta come URI di reindirizzamento solo indirizzi HTTPS con un nome di dominio vero (non un IP privato), oltre a `localhost`: con Tailscale va bene un nome `<macchina>.<tailnet>.ts.net` con HTTPS (vedi [produzione.md](produzione.md)).

## 6. Ruoli

Il ruolo è in `app_user.role`. Il `pm` è legato alle **aree** che può modificare (`user_area`: utente, area) e può avere delle **spunte** (`user_flag`: utente, spunta). **Le spunte le dichiarano i moduli** (dal 26 novembre 2026, [moduli-architettura.md](moduli-architettura.md), §8.5): oggi **Treasury** la dichiara il registro di cassa (`treasury.contract.ts`) e **Sponsors** il budget (`budget.contract.ts`); ognuna dice per quali ruoli vale (oggi solo `pm`). La pagina Users mostra le spunte che i moduli dichiarano (`GET /api/flags`), `PATCH /api/users/:id` accetta `flags`, **l'elenco intero** che si vuole (una spunta che nessuno dichiara è un errore 400, e così una spunta per un ruolo che non può averla), e chi cambia ruolo perde le spunte che il nuovo ruolo non può avere. **Anche le regole dei permessi si dichiarano** (`permissionRules` e `can(utente, chiave)` in `platform.public.ts`: un permesso vale se una delle regole dichiarate lo concede). Dal passo G4 `canManageCash` (admin, o pm con Treasury) la dichiara il registro di cassa (`treasury.contract.ts`), e il ponte tesoreria×budget aggiunge a `canChangeInflows` il pm con Treasury (`treasury-budget.contract.ts`); dal passo G6 admin e pm con Sponsors li concede il budget (`budget.contract.ts`), che dichiara anche `canManageFunds` (admin e pm con Sponsors; `canEditShared` di `/api/me` è lo stesso permesso) e `canManageSuppliers` (admin e pm). Dal passo G5 `canManageInventory` (admin e pm) la dichiara l'inventario (`inventory.contract.ts`); le categorie di Settings, che servono anche al budget, hanno la loro regola nel nucleo (`canKeepCategories`, admin e pm). Con un modulo spento (G8) le sue regole valgono lo stesso: gli interruttori nascondono, non tolgono permessi (con la tesoreria spenta il BANK di CASH FLOW lo scrive a mano chi teneva i soldi). Le spunte di un modulo spento non si vedono in Users e restano salvate, tranne quando la persona passa a un ruolo che non può averle: allora si tolgono anche quelle ([moduli.md](moduli.md), §2). Nello storico una spunta data o tolta è una riga di `user_flag`, chiamata «user 7, box treasury».

| Azione | `admin` | `pm` («User») | `pm` con **Treasury** | `pm` con **Sponsors** | `viewer` |
| --- | --- | --- | --- | --- | --- |
| Vedere tutto: aree, viste, grafici, analisi (il registro no, vedi sotto) | sì | sì | sì | sì | sì |
| Voci e progetti (aggiungere, modificare, eliminare) | tutte le aree | **solo le aree assegnate** | **solo le aree assegnate** | **solo le aree assegnate** | no |
| Fondi e contratti (CASH FROM) | sì | **no** | **no** | **sì** | no |
| BANK scritto a mano (CASH FLOW), segnare un inflow come ricevuto (e riprenderlo indietro) | sì | **no** | **sì** | **no** | no |
| Aggiungere un inflow (CASH FLOW) e cancellarlo | sì | **no** | **sì** | **sì** (non uno già ricevuto: `403`) | no |
| **Registro di cassa** (vederlo e scriverlo, le sue liste, l'import, i collegamenti alle righe del budget) | sì | **no** (`403`) | **sì** | **no** (`403`) | no (`403`) |
| **TO PAY**: vedere le righe da pagare, di tutte le aree (fase D, 27 novembre 2026) | sì | **sì** | sì | sì | no (`403`) |
| **Ordini** di TO PAY: raggruppare righe comprate insieme, aggiungerne, toglierne | tutte le righe | **solo le righe delle aree assegnate** | **tutte** le righe | come il pm | no (`403`) |
| Rinominare o sciogliere un ordine | sì | solo se può cambiare **tutte** le sue righe | sì | come il pm | no |
| **Pagare** le righe (TO PAY, «Pay») | sì | **no** (`403`) | **sì** | **no** (`403`) | no |
| Scegliere la stagione da guardare (menù) | sì | sì | sì | sì | sì |
| Stagioni: crearle, la loro macchina, la sola lettura (Settings) | sì | no | no | no | no |
| Fornitori (aggiungere, eliminare) | sì | **sì** | **sì** | **sì** | no |
| **Inventario** (articoli, arrivi, movimenti, immagini, distinte dei componenti) | sì | **sì**, qualunque area | **sì** | **sì** | no (lo vede) |
| Utenti, ruoli, aree assegnate, le spunte Treasury e Sponsors | sì | no | no | no | no |
| Impostazioni (pagina Settings, [impostazioni.md](impostazioni.md)) | sì, tutta | categorie, unità, posti e Item types (non il calcolo, le aliquote IVA e le stagioni) | come il pm, più le liste del registro | come il pm | no |
| Storico delle modifiche | sì | **sì** (tutto) | **sì** | **sì** | no |

**HOME** mostra a ognuno solo ciò che può usare (7 dicembre 2026): le cose da fare di chi le può fare (un viewer non ne ha); a un `pm` con delle aree, il budget e gli acquisti in arrivo di quelle (gli altri vedono tutte le aree); le scadenze dell'IVA solo a chi vede TO PAY (le toglie il server).

`canWrite(utente, area)` (in `auth.service.ts`): `admin` → sì; `pm` → sì solo se l'area è tra le sue; `viewer` → no. Gli sponsor e i loro contratti (CASH FROM) usano `canManageFunds`: `admin`, e il `pm` con la spunta `sponsors` (una riga di `user_flag`; su un altro ruolo non conta). I soldi del team (registro, inflow, BANK) usano `canManageCash`: `admin`, e il `pm` con la spunta `treasury` (una riga di `user_flag`; su un altro ruolo non conta). I fornitori usano `canManageSuppliers` (chiunque non sia `viewer`, dichiarato dal budget) e lo storico `canViewHistory` (idem); l'inventario e le sue liste `canManageInventory` (idem, dichiarato dall'inventario), le categorie `canKeepCategories` (idem); il resto della pagina Settings `canManageSettings` (solo `admin`).

In una stagione **in sola lettura** nessuno, admin compreso, cambia il budget (voci, progetti, fondi, contratti, ingressi, BANK): il server risponde `409` e il sito nasconde i comandi. L'admin la riapre da Settings ([stagioni-anni-fiscali-e-macchine.md](stagioni-anni-fiscali-e-macchine.md)).

Un `pm` senza aree assegnate non modifica nessuna area, ma può gestire i fornitori e leggere lo storico. Se un `pm` deve poter modificare tutto, gli si assegnano tutte le aree.

## 7. Utenti

- Tabella `app_user`: email (unica, senza distinzione di maiuscole), nome, ruolo, attivo, data di creazione. Le spunte sono righe di `user_flag` (utente, spunta; unica per coppia; con lo storico), dalla migrazione `0040`: prima erano due colonne di `app_user`, copiate e tolte dalla migrazione. **Non c'è "ultimo accesso"**: ogni scrittura è nello storico, e un campo che cambia a ogni login lo riempirebbe di rumore.
- **Primo accesso = `viewer`**, creato in automatico. Un'email in `ADMIN_EMAILS` nasce `admin` (e se esiste già con un altro ruolo viene promossa al login).
- Chi lascia il team si **disattiva** (non si cancella), per non rompere lo storico.
- Pagina **Users** (solo admin): ruolo, aree (visibili per i `pm`) e casella "Active", con salvataggio immediato. La casella **Search** (7 dicembre 2026) filtra le persone per nome, email e ruolo (come si chiama nel sito: «user» per il `pm`).
- **Almeno un admin attivo**: il server rifiuta (409) di retrocedere o disattivare l'ultimo.

## 8. Storico delle modifiche

### 8.1 Tabella, non file

Hai proposto un file di log o una tabella; abbiamo scelto la **tabella**, scritta nella stessa transazione della modifica:

| | File di log | Tabella nel database |
| --- | --- | --- |
| Coerenza con i dati | no: se il server cade tra scrittura e log, non coincidono | **sì**: o c'è la modifica e il suo storico, o nessuno dei due |
| "Cos'è successo alla voce 91?" | si cerca nel testo | una query |
| Pagina "History" | va costruito un lettore | si legge dal database |
| Backup e nuovo server | va curato a parte | è nel backup del database |

Il log normale del server (una riga JSON per richiesta) resta per il debug, ma non è lo storico.

### 8.2 Come si scrive: un trigger

`audit_log`: istante, chi (`actor_id`, **senza chiave esterna**: lo storico deve sopravvivere a tutto), tabella, id della riga, azione (`insert`/`update`/`delete`), **valori prima e dopo** (`jsonb`).

Lo scrive una funzione PostgreSQL unica, `audit_row()`, agganciata con un **trigger** a `project`, `budget_line`, `line_figures`, `line_fund`, `fund`, `fund_contract`, `team_inflow`, `bank_snapshot`, `supplier`, `app_user`, `user_area` (migrazione `0002_audit_triggers.sql`, scritta a mano) e, dall'inventario, a `inventory_item`, `stock_movement`, `component_part` (migrazione `0005`) e `item_datasheet` (migrazione `0014`), `item_type`, `item_type_param`, `item_param_value` (migrazione `0016`); **non** a `item_image` né a `item_datasheet_file`, che sono binarie (di un'immagine cambia `image_updated_at` dell'articolo, di una scheda dati c'è la riga di `item_datasheet`). Chi sta scrivendo glielo dice `runWrite`: all'inizio della transazione esegue `select set_config('app.actor_id', '<id>', true)`, valido solo per quella transazione.

- **Non si può dimenticare**: ogni scrittura è tracciata, anche quelle fatte a mano con SQL;
- registra anche le **cancellazioni a cascata** (cancellare un progetto registra ogni voce e ogni riga di cifre che spariscono);
- una richiesta che fallisce (rollback) **non lascia traccia**;
- senza attore (il seed, l'importer, la creazione di un account al primo accesso) `actor_id` è nullo e la pagina mostra "system". Il caricamento del foglio scrive quindi molte righe "system": è normale.

Il trigger gira con i diritti del **proprietario** delle tabelle (`SECURITY DEFINER`, migrazione `0003_audit_definer.sql`), mentre l'API si collega con un altro utente (`erp_app`) che di `audit_log` può **solo leggere**: con le credenziali dell'API non si può né aggiungere né modificare né cancellare lo storico, né spegnere il trigger. Chi ha le credenziali del proprietario sì: sono quelle da tenere al sicuro (solo per i rilasci). L'utente dell'API lo crea `pnpm db:roles` (dopo le migrazioni; si può ripetere, e cambia la password); `src/db/app-role.test.ts` elenca ciò che gli è vietato.

Non sa *perché* è stato modificato, vede solo i valori. Per un bilancio basta.

### 8.3 Come si legge

- `GET /api/audit?table=&rowId=&actorId=&search=&before=&limit=` (admin e pm; ai pm senza le righe delle anagrafiche, dei token e di `role_sync`, che hanno permessi per campo: il pm legge lo storico di un record dal REGISTRY, con i soli campi che vede): le modifiche più recenti per prime; `limit` 1-500 (predefinito 100); `before` = id da cui continuare (la risposta dà `next`). Per ogni voce: istante, persona, tabella, riga, azione, un'etichetta leggibile (la voce, il progetto, il fondo…) e l'elenco dei **soli campi cambiati** (prima → dopo). Il campo `version` (il contatore del blocco ottimistico) si ignora quando è l'unica differenza.
- Pagina **History**: tabella con la casella **Search**, il filtro per tipo di dato e "Load older changes". Gli inserimenti e le cancellazioni mostrano i campi in un blocco apribile.
- **La ricerca** (7 dicembre 2026, parametro `search`) è del server e guarda **tutto lo storico**, non solo le righe caricate: chi ha fatto la modifica (nome o email) e i **valori** della riga, prima o dopo (non i nomi delle colonne; maiuscole non contano; `%` e `_` sono caratteri normali). Quando una riga di un salvataggio corrisponde si mostra **tutto il salvataggio**: il prezzo di una voce sta in una riga senza il nome della voce, e cercando il nome si trova lo stesso. Per un salvataggio di molte righe insieme (per esempio «Copy to ACTUAL» di un progetto) si vedono quindi anche le altre. Le righe che un `pm` non può leggere non contano nemmeno per la ricerca. Legge lo storico intero a ogni ricerca: va bene per migliaia di righe, non per centinaia di migliaia.
- Limiti noti: i numeri passano da JSON, quindi sono numeri e non stringhe esatte (per leggere, non per calcolare); i campi di collegamento mostrano l'id (`fund_id: 3`) e non il nome; non c'è ancora il filtro per persona nella pagina (l'API lo ha: `actorId`).

### 8.4 Il numero del salvataggio (fase F, Ctrl+Z: tappa 1, 30 novembre 2026)

Per annullare con Ctrl+Z (§8.5 e §8.6) lo storico deve sapere quali righe sono **un salvataggio**: una cella del budget può toccare la riga, le sue cifre e i suoi fondi, e Ctrl+Z le rimette tutte insieme.

- **Il numero**: una sequenza, `change_seq`, e la colonna `audit_log.change_id` (con indice), migrazione `0044_change_ids.sql`. `runWrite` (`apps/api/src/core/tx.ts`), all'inizio della transazione, prende un numero dalla sequenza e lo dice al database **nella stessa istruzione** che dice chi scrive (`set_config('app.change_id', nextval('change_seq')::text, true)`): nessuna query in più. `audit_row()` (riscritta nella stessa migrazione, sempre con i diritti del proprietario) lo scrive su ogni riga dello storico della transazione. Una sequenza e non il numero della transazione di Postgres: la sequenza si salva e si ripristina con il backup.
- **La risposta lo dice**: ogni richiesta che scrive (POST, PUT, PATCH, DELETE) e va a buon fine risponde con l'intestazione **`X-Change-Ids: 12`** (più numeri separati da virgola se ha fatto più transazioni; `apps/api/src/core/changes.ts`, agganciato in `app.ts`). Un numero c'è solo dopo il commit e solo se la transazione ha cambiato qualcosa (una riga dello storico con quel numero): un salvataggio vuoto non avrebbe niente da annullare. Le letture e le richieste rifiutate non hanno l'intestazione. Il sito la legge per sapere cosa annullare (tappa 3); il proxy dell'IT non deve toglierla ([rilascio.md](rilascio.md)).
- **Le scritture che non si annullano** non prendono il numero (`runWrite(actor, fn, { undoable: false })`), e le loro righe dello storico hanno `change_id` vuoto:
  - le **foto** dei pezzi e le **schede dati** (i file non sono nello storico: Ctrl+Z non potrebbe rimetterli), e i **file** caricati in un campo delle anagrafiche;
  - le **chiavi dei servizi** (rimettere una chiave revocata è una questione di sicurezza);
  - **il legame con le anagrafiche per i ruoli** (Settings › Registry), che cambia gli account;
  - gli **import**: il registro dall'Excel, le anagrafiche da CSV, Excel e JSON (`registryWrite` con origine `import`), e da NocoDB, che scrive con le funzioni normali del registro e per questo gira tutto dentro `withoutUndo` (`core/changes.ts`: dentro, nessuna scrittura prende il numero);
  - i **moduli pubblici** compilati (origine `form:`), il seed;
  - fuori da `runWrite`, e quindi senza numero, ci sono già il login (l'account creato al primo accesso), la sincronizzazione dei ruoli quando cambia un record e le scritture fatte a mano o dagli strumenti.
- **Permessi**: l'utente dell'API (`erp_app`) ha `USAGE` sulla sequenza (`db:roles`, `src/db/app-role.ts`); lo storico resta per lui solo da leggere.
- **Prove**: `apps/api/src/core/changes.routes.test.ts` (il numero nella risposta e su ogni riga di un salvataggio, uno nuovo per ogni salvataggio; niente intestazione per una lettura, una scrittura rifiutata o una che non cambia niente; niente numero per chiave, foto, tabella da CSV e dentro `withoutUndo`).
- **Annullare e rifare** sono nei due paragrafi qui sotto (§8.5 il server, §8.6 il sito).

### 8.5 Annullare e rifare (fase F, tappa 2, 30 novembre 2026)

**`POST /api/changes/undo`** `{ ids: [12] }` (i numeri di un salvataggio, cioè l'intestazione `X-Change-Ids` di una risposta; al più 100) rimette le righe di quel salvataggio com'erano e risponde `{ changeId, summary }`: `changeId` è il numero dell'annullamento, che è a sua volta un salvataggio (**rifare è annullare l'annullamento**, con la stessa chiamata), `summary` le frasi del messaggio («"Brake pads": item Brake discs → Brake pads», «"Cable" taken away», «"Drill" put back», e cosa non torna). Il codice è nel nucleo, `apps/api/src/platform/changes/`.

**Come lo fa**, in una sola transazione della persona (`runWrite`):
1. legge dallo storico le righe con quei numeri, in ordine. Se non ce n'è, o una è di un'altra persona → **404** (non si dice che esistono); se la prima ha più di **24 ore** → **409** «older than a day: change it by hand (the History shows what it was)»; più di **5.000** righe → **409** «too big to undo» (riga 18 di [hardcoded-registry.md](hardcoded-registry.md));
2. trova il **proprietario** di ogni tabella: ogni modulo, ponte e il nucleo dichiara nel suo contratto le tabelle che Ctrl+Z rimette e quelle che non rimette mai (`undoRules`). Una tabella di un modulo spento (o di un ponte spento) → **404** con codice `module-off`. Le righe delle tabelle che non si rimettono mai (`api_token`, `role_sync`, `item_datasheet`) **restano come sono**: una persona cancellata torna senza le sue chiavi, un pezzo senza le sue schede dati, e il messaggio lo dice («"Manual" does not come back»); un salvataggio fatto solo di quelle → 409;
3. il **controllo di ogni proprietario**, con le regole dei suoi servizi per la persona com'è **oggi** (§ sotto): permessi, area, stagione aperta. Un rifiuto è il suo errore (403, 409);
4. **blocca** le righe toccate che ci sono ancora;
5. **nessuno le ha cambiate dopo**: se lo storico ha una riga più recente per una di quelle righe (anche della stessa persona, da un'altra pagina) → **409** «"<nome>" was changed again afterwards by <persona>: change it by hand»;
6. **le rimette percorrendo lo storico al contrario**: un inserimento si cancella, una modifica si riscrive dalla riga di prima, una cancellazione si reinserisce con lo stesso id. I valori si leggono direttamente dallo storico nel database (`jsonb_populate_record`), senza passare dal server: niente si arrotonda. La colonna `version` (righe del budget, record delle anagrafiche) non torna indietro ma **sale di uno**, così una pagina aperta altrove si accorge del cambio. Le **chiavi esterne si controllano al commit** (`SET CONSTRAINTS ALL DEFERRED`): lo storico scrive una riga cancellata a cascata **prima** delle sue figlie, quindi al contrario le figlie tornano prima della madre. Per questo la migrazione `0045` ha reso tutte le chiavi esterne `DEFERRABLE INITIALLY IMMEDIATE`: per ogni altra scrittura non cambia niente (si controllano subito, e le cascate agiscono subito comunque); **una chiave esterna nuova va resa rinviabile nella sua migrazione** (una prova lo controlla);
7. **non ha toccato altro**: le righe dello storico dell'annullamento devono riguardare esattamente le righe del salvataggio. Se una cancellazione ne ha trascinate altre a cascata (una riga creata e poi pagata: cancellarla toglierebbe il legame del pagamento) → **409** «Undoing this would also change "<nome>": change it by hand», e tutto torna indietro;
8. i **seguiti** dei proprietari: le anagrafiche fanno sentire il cambio ai loro ascoltatori (i ruoli presi dal registro) e, dopo il commit, chiamano i webhook dei record rimessi (un record che torna è un `create`, uno che sparisce un `delete`, gli altri `update`, con origine `undo`); la tesoreria dice ai ponti ogni movimento rimesso (`entryChanging`), e il ponte rifiuta se le righe del budget che paga non ci stanno più; l'inventario toglie la foto a un pezzo che torna senza.

**Le regole dei proprietari** (le stesse dei servizi che scrivono quelle tabelle):

| Proprietario | Tabelle | Chi può annullare |
| --- | --- | --- |
| nucleo | `category` | admin e User (come in Settings) |
| nucleo | `vat_rate`, `setting`, `season`, `app_user`, `user_area`, `user_flag`, `app_module` | admin |
| budget | `project`, `budget_line`, `line_figures`, `line_fund` | chi può cambiare l'area del progetto (`canWrite`), stagione aperta |
| budget | `fund`, `fund_contract` | chi tiene gli sponsor (`canManageFunds`), stagione aperta |
| budget | `team_inflow`, `bank_snapshot`, `supplier` | `canChangeInflows`, `canManageCash`, `canManageSuppliers`; stagione aperta per inflow e BANK |
| tesoreria | `cash_entry`, `cash_opening`, `cash_year`, `cash_category`, `cash_method`, `cash_account` (dal 1 dicembre 2026) | `canManageCash` |
| inventario | `inventory_item`, `stock_movement`, `component_part`, `item_param_value`, `item_type`, `item_type_param`, `category_field`, `unit`, `location` | `canManageInventory` |
| anagrafiche | `reg_record`, `reg_link` | chi può modificare quel record (o la tabella, se il record non c'è più); rifiutato se il record tornerebbe con un file che non c'è più |
| anagrafiche | `reg_table`, `reg_field`, `reg_view`, `reg_webhook` | chi gestisce la tabella; un admin se la tabella non c'è più |
| anagrafiche | `reg_settings`, `reg_comment` | admin; il commento solo chi l'ha scritto |
| ponte tesoreria×budget | `cash_entry_line`, `inflow_receipt`, `category_voce` | `canManageCash`, stagione aperta della riga |
| ponte tesoreria×budget | `purchase_order`, `order_line` | chi può raggruppare ogni riga dell'ordine, stagione aperta |
| ponte inventario×budget | `receipt_line`, `movement_project`, `item_make_project` | `canManageInventory` |
| ponte inventario×budget | `line_item` (l'articolo di una lavorazione) | chi può cambiare l'area della voce, in una stagione aperta |
| non si annullano | `api_token` (nucleo), `item_datasheet` (inventario), `role_sync` (ponte anagrafiche×accesso) | — |

**Limiti noti.** Un salvataggio che ha toccato anche righe che la persona non potrebbe cambiare oggi si annulla solo tutto o niente: per esempio uno User che rinomina una categoria cambia anche le righe del budget di altre aree che la usano, e quell'annullamento lo può fare solo chi può cambiarle tutte; un record delle anagrafiche cambiato con i ruoli dal registro accesi cambia anche gli account, e annullarlo chiede l'admin. I vincoli fra righe che il database non conosce li controllano i seguiti dei proprietari (i movimenti del registro e le righe che pagano) o i servizi la prossima volta che si scrive.

**Prove**: `apps/api/src/platform/changes/changes.routes.test.ts` (una cella del budget annullata e rifatta con `version` +1; una riga cancellata che torna con le sue cifre e i suoi fondi, con gli stessi id, e una nuova che sparisce; un pagamento del registro che torna con le righe che pagava; un ordine che sparisce; un pezzo che torna senza la sua scheda dati, e il messaggio che lo dice; un record delle anagrafiche; i rifiuti: cambiato dopo, una cascata, di un altro, più vecchio di un giorno, stagione chiusa, area tolta, spunta Treasury tolta, modulo spento; ogni tabella con lo storico ha la regola di un solo proprietario, il proprietario del suo file di schema; ogni chiave esterna è rinviabile).

### 8.6 Ctrl+Z nel sito (fase F, tappa 3, 30 novembre 2026)

- **Cosa si annulla**: fuori dalle caselle in cui si scrive, **Ctrl+Z** (⌘Z sul Mac) annulla l'ultimo salvataggio fatto **in questa pagina** (anche dai suoi popup), **Ctrl+Shift+Z** (⌘⇧Z; Ctrl+Y anche su Windows) lo rifà. Dentro una casella di testo, e in una cella della griglia del budget mentre la si modifica, i tasti restano del browser (annulla il testo). Una spunta, un pulsante e un menù a tendina non hanno un annullamento loro: lì Ctrl+Z annulla il salvataggio.
- **La lista** (`apps/web/src/core/undo.ts`): per ogni pagina (l'indirizzo, senza `?…`) due pile, da annullare e da rifare, con i soli **numeri** dei salvataggi (i dati da rimettere li legge il server dallo storico). Sta in `sessionStorage`: **ogni scheda del browser ha la sua**, e resiste a un ricaricamento della pagina. Al più **100** salvataggi per pagina, per **un giorno** (`undoRules`, riga 19 di [hardcoded-registry.md](hardcoded-registry.md)); un salvataggio nuovo svuota «da rifare» di quella pagina, come in ogni programma. È della persona: chi entra in una scheda dove era entrato un altro parte vuoto, e il **logout** la cancella con le bozze.
- **Da dove arrivano i numeri**: `request()` (`core/api.ts`), il punto unico di tutte le chiamate, legge `X-Change-Ids` da ogni risposta riuscita (anche da quelle senza contenuto, 204) e lo aggiunge alla pagina in cui si è. Nessuna pagina va toccata: un modulo nuovo ha Ctrl+Z da sé. Le chiamate di annullamento e di rifacimento passano da `postAside`, che non le conta come salvataggi della pagina: il loro numero va nell'altra pila.
- **I tasti** (`platform/undoKeys.ts`, montato una volta dalla Shell): il filtro dei tasti è una funzione pura (`undoKeyOf`, con la sua prova); un tasto già gestito da altri non si tocca; una pressione alla volta (la seguente aspetta la risposta). Dopo ogni annullamento tutte le pagine rileggono i loro dati (`invalidateQueries`, come dopo ogni scrittura). **Un rifiuto** (cambiato dopo, non più permesso, troppo vecchio…) si mostra in rosso e quel salvataggio esce dalla lista: si cambia a mano, e Ctrl+Z dopo passa al precedente.
- **La griglia del budget** (AG Grid) ha un suo annullamento delle celle (`undoRedoCellEditing`), spento come è di base: Ctrl+Z su una cella selezionata è quello del sito.
- **Un modulo aperto sulla cosa annullata** (il pannello di una riga del budget, la modifica di un pezzo, un movimento del registro): se nessuno l'ha toccato mostra i valori nuovi; se c'è già scritto qualcosa avvisa «… changed after you started writing: check before saving · Start again from the current values». È `useDraft` a farlo, per ogni form che passa `base` e il cui valore iniziale segue i dati letti ([stile-interfaccia.md](stile-interfaccia.md), bozze).
- **Prove**: `apps/web/src/core/undo.test.ts` (le pile per pagina, rifare svuotato da un salvataggio nuovo, la scadenza, il massimo, la persona e il logout, i numeri dell'intestazione, i tasti su Mac e Windows, le caselle).

## 9. Cosa è fatto e cosa aspetta

| Fatto | In sospeso |
| --- | --- |
| login Google completo (codice, PKCE, verifica del token, dominio) provato con un Google finto e chiavi di prova | il **dominio** esatto e un **client OAuth** su Google Cloud (serve chi amministra il Workspace) per provarlo con Google vero |
| JWT 24 h, utente riletto dal database, accesso di sviluppo, controllo CSRF | le email dei **primi admin** per `ADMIN_EMAILS` in produzione |
| ruoli con aree, pagine Users e History, interfaccia che segue i permessi (provata nel browser con admin, pm e viewer) | **layout** di accesso, Users, History e Settings **non progettati su Figma**: usano solo token e componenti del design system; da rivedere quando ci sarà il disegno |
| storico con trigger, lettura con filtri e paginazione | server, HTTPS, proxy, rilascio, backup ([produzione.md](produzione.md)) |

Il limite di richieste e le intestazioni dell'API ci sono; mancano HTTPS e le intestazioni delle pagine del sito (le serve il proxy, da decidere: [produzione.md](produzione.md)).

## 10. Le migrazioni restano

Le migrazioni *creano* le tabelle (e le cambiano nel tempo); il caricamento del foglio le *riempie*, **una volta**. Sul server la sequenza è: **migrazioni → dati di base → caricamento del foglio**; dopo, l'app è la fonte dei dati. Con `app_user`, `user_area` e `audit_log` un database di produzione già pieno riceve le nuove tabelle senza perdere niente: è ciò che fa una migrazione. Le migrazioni diventano un passo automatico di ogni rilascio.

## 11. Test

| File | Cosa prova |
| --- | --- |
| `core/auth-config.test.ts` | la configurazione: segreto corto, indirizzo, regole di produzione, modalità proxy |
| `platform/auth/proxy.test.ts`, `proxy-login.routes.test.ts` | l'accesso dietro il proxy (§12) |
| `platform/auth/google.test.ts` | la verifica vera del token con chiavi e "token endpoint" finti: valido, destinatario sbagliato, scaduto, emittente o firma sbagliati, email non verificata, dominio sbagliato o assente, rifiuto di Google, parametri e PKCE |
| `platform/auth/auth.routes.test.ts` | 401 senza cookie, token falsi/scaduti/di tipo sbagliato, persona disattivata bloccata subito, ruolo letto dal database, CSRF (anche con `Host` riscritto da un proxy), `/me`, tutto il giro del login (primo accesso viewer, admin da `ADMIN_EMAILS`, errori), accesso di sviluppo, uscita |
| `platform/auth/roles.test.ts` | la matrice dei ruoli su tutte le scritture (viewer, pm della propria area e di un'altra, pm senza aree, admin) |
| `platform/users/users.routes.test.ts` | elenco, cambio di ruolo/aree/attivo, effetto immediato, ultimo admin, input sbagliato |
| `platform/audit/audit.routes.test.ts` | cosa viene registrato (insert/update/delete, cascata, rollback, nessun attore), permessi di lettura, filtri, paginazione |
| `platform/auth/auth.routes.test.ts` (login) | anche le parole di `login_error`: mai testo libero |
| `src/db/app-role.test.ts` | l'utente dell'API: non è superutente, legge e scrive i dati, **non può** scrivere `audit_log`, cambiare la struttura, spegnere il trigger, vedere le migrazioni; `ensureAppRole` ripetibile e con nomi/password qualunque |
| `src/security.test.ts` | SQL injection (nessun `sql.raw`, solo modelli `sql` in `execute()`/`query()`, 8 payload in tutti i campi di testo, richieste ostili su id e query string, campi extra ignorati), intestazioni di sicurezza, limite di richieste (per indirizzo, accesso più severo, salute esclusa, `X-Forwarded-For` finto) |
| `apps/web/src/platform/permissions.test.ts`, `loginProblem.test.ts` | la regola "chi può modificare quest'area" e le parole di errore dell'accesso |

## 12. Accesso dietro il proxy dell'organizzazione (`X-Email`)

**Stato: fatto e provato in locale** (27 ottobre 2026), con un finto proxy; il proxy vero di IT non è stato provato.

Il sito sta **dietro un proxy di accesso** gestito da IT: è lui che fa entrare le persone (HTTPS, login dell'organizzazione) e che, a ogni richiesta, mette la mail di chi è dentro nell'header **`X-Email`**, **sostituendo** quello che il browser avesse mandato (confermato da IT). L'app non ha quindi né pagina di accesso, né cookie, né JWT, né Google: **è chi è scritto nell'header**, e le ACL (ruolo e aree) restano nostre, legate alla mail, nella pagina Users.

```mermaid
flowchart LR
  B[Browser] -->|HTTPS, login dell'organizzazione| P[Proxy di IT]
  P -->|"HTTP, X-Email: mario@team.org"| W[web: Caddy]
  W -->|solo dagli indirizzi di PROXY_IPS| A[API]
  A --> D[(database)]
```

### Come si attiva

Nel `.env` del server: `TRUSTED_EMAIL_HEADER=X-Email` (il nome dell'header), `PROXY_IPS` (gli indirizzi del proxy), `PUBLIC_URL` (l'indirizzo `https://` del proxy), `SITE_ADDRESS=:80`. Senza `TRUSTED_EMAIL_HEADER` l'app resta com'era (Google). Le due cose **non si mescolano**: con l'header, `GOOGLE_*`, `DEV_LOGIN_EMAIL` e `JWT_SECRET` non servono, e l'API si **rifiuta di partire** se ci sono le prime due (un secondo ingresso aggirerebbe le regole del proxy). Tabella completa delle variabili in [rilascio.md](rilascio.md).

### Cosa fa l'API a ogni richiesta

| Caso | Risposta |
| --- | --- |
| header assente, vuoto, non una mail, o più mail (`a@x.org, b@x.org`) | **401** («Not signed in»): la richiesta non è passata dal proxy |
| mail valida di una persona che non c'è | la crea come **`viewer`**, con il nome ricavato dalla mail (`mario.rossi@…` → «Mario Rossi»); se è in `ADMIN_EMAILS`, come `admin` |
| mail di una persona che c'è | la trova senza badare alle maiuscole; ruolo e aree sono quelli della pagina Users; **il nome non viene sovrascritto** (quello della mail è solo una stima) |
| persona **disattivata** | **403** «This account has been deactivated», anche se il proxy la lascia passare: **disattivare dalla pagina Users è il modo di togliere l'accesso** |
| due richieste insieme di una persona nuova | un solo account (la seconda trova quello della prima) |
| un cookie di sessione | **ignorato**: conta solo l'header |
| scrittura da un altro sito (`Origin` che non è `PUBLIC_URL`) | **403** anche con l'header giusto: il proxy lo mette a tutte le richieste del browser, comprese quelle fatte da un altro sito, quindi il controllo contro le richieste cross-site (§3) **resta indispensabile** |
| `/api/auth/login`, `/callback`, `/dev-login` | **503 / reindirizzamento / 404**: non ci sono |

Il sito lo sa da `GET /api/auth/config` (`proxy: true`): non mostra il pulsante **Sign out** (non c'è niente da cui uscire qui); se manca l'header mostra «Sign-in is done by your organisation's login» con il pulsante *Try again*; per un account disattivato mostra la frase del server.

Il costo: una piccola transazione per richiesta invece della lettura per id di prima; nelle prove 2,0 ms (`/api/me`), 5,4 ms (il foglio di un'area) e 2,9 ms (l'inventario), passando anche da Caddy: come prima.

### Perché l'header è una password, e come lo proteggiamo

Chi riesce a mandare **direttamente** all'app `X-Email: <un admin>` diventa quell'admin e vede e cambia tutto (le `ADMIN_EMAILS` non sono un segreto). Quindi **nessuno tranne il proxy deve poter parlare con l'app**. Tre difese, una sopra l'altra:

1. **`PROXY_IPS`** (`Caddyfile`): Caddy risponde **403** a chiunque non arrivi dagli indirizzi elencati, **prima** di servire il sito o girare qualcosa all'API; il testo del 403 dice l'indirizzo che ha visto («Forbidden (your address: …)»), così si compila senza indovinare. Caddy si fida di `X-Forwarded-For` (l'indirizzo vero del visitatore, per il limite di richieste) solo da quegli stessi indirizzi. `WEB_BIND` limita anche su quale indirizzo del server ascolta la porta.
2. **Nessuna porta pubblica** per `api` e `db` (`docker-compose.prod.yml`): l'unico modo di arrivare all'API è passare da Caddy.
3. **L'API rifiuta** tutto ciò che non è **una sola** mail valida, quindi un header doppio (se il proxy aggiungesse invece di sostituire) non fa entrare nessuno.

Cosa **non** copre: chi controlla il proxy o una macchina i cui indirizzi sono in `PROXY_IPS`. Se il proxy gira **sullo stesso server**, Docker fa vedere le connessioni locali con l'indirizzo del suo ponte (per esempio `172.20.0.1`) e quello va messo in `PROXY_IPS`: ogni altro programma di quel server potrebbe allora parlare all'app come il proxy. Un segreto condiviso in un secondo header sarebbe una difesa in più (IT non l'ha previsto; si aggiunge in poche righe se lo vorranno).

### Gli indirizzi che il proxy lascia passare senza login (anagrafiche)

Le anagrafiche hanno indirizzi che il proxy di IT lascia passare **senza** il suo login ([produzione.md](produzione.md), A7):
- **i moduli e le viste pubbliche** (`/api/registry/public/*`): lì l'API **non riconosce nessuno**, nemmeno con l'intestazione (`addAuthHook`, `isOpenPath`), e Caddy la toglie comunque. Un `X-Email` falso non fa compilare un modulo a nome di altri (`proxy-login.routes.test.ts`). I moduli per i membri si compilano all'indirizzo dietro il login (`/api/registry/forms/by-slug/…`, [anagrafiche.md](anagrafiche.md) §8.3);
- **`/ext/*`**, l'ingresso dei servizi: Caddy lo gira all'API come `/api/*` togliendo l'intestazione, quindi lì vale solo un token (`Authorization: Bearer`, §13).

### Cosa resta aperto

- **Mail mai vista = `viewer`** (vede tutti i dati). Va bene se il proxy lascia entrare **solo il team**; se lascia entrare tutta l'organizzazione, una mail mai vista dovrebbe restare fuori finché un admin non la aggiunge: serve un «Add user» nella pagina Users (non c'è). **Da chiedere a IT: chi passa dal proxy?**
- **Uscita e sessione scaduta.** Non c'è un indirizzo di uscita (Sign out è nascosto). Se alla scadenza il proxy risponde alle chiamate dell'app con un reindirizzamento al login invece di 401, le chiamate falliscono e l'app mostra «The server cannot be reached»: ricaricando la pagina il proxy porta al login. Da vedere con il proxy vero.
- **Google** resta nel codice, spento (non l'ho tolto).

### Prove

- `platform/auth/proxy.test.ts` (3): la mail dall'header (maiuscole, spazi, due indirizzi, malformata, troppo lunga) e il nome dalla mail.
- `platform/auth/proxy-login.routes.test.ts` (14): 401 senza header o con header non valido; il cookie non vale; persona nuova `viewer` con il suo nome; stessa persona con maiuscole diverse; `ADMIN_EMAILS`; il nome esistente resta; **dieci richieste insieme di una persona nuova fanno un solo account** (con le connessioni già aperte; senza la protezione il test fallisce con dei 409); disattivata 403; il pm scrive nella sua area e non in un'altra; la persona nuova legge e non scrive; lo storico registra chi; la scrittura da un altro sito è rifiutata; Google e accesso di sviluppo spenti; il nome dell'header è quello configurato.
- `core/auth-config.test.ts` (6 nuovi): la modalità proxy non vuole segreto né Google, il nome dell'header minuscolo, nessun secondo ingresso, nome non valido, in produzione https.
- **Nel browser, con un finto proxy** (uno script fuori dal repository che sostituisce `X-Email`, come fa quello vero): entra da solo come admin, nessun Sign out, tutte le 22 pagine, una scrittura e una cancellazione (l'`Origin` passa il controllo con `PUBLIC_URL` dietro il proxy), la pagina Users con le persone entrate, un account disattivato (messaggio), una richiesta senza header (pagina «Try again»). Con `curl`: un indirizzo non ammesso riceve 403 con il suo indirizzo, uno ammesso passa, l'header doppio è 401.

## 13. Token per i servizi

**Stato: fatto e provato** (21 novembre 2026), insieme alle anagrafiche ([anagrafiche.md](anagrafiche.md), §10.1).

- Un admin crea un token in **Settings › App › API tokens** (stanno in App perché valgono per tutto l'ERP e restano anche a Registry spento, [moduli.md](moduli.md); prima del 23 novembre 2026 erano in Settings › Registry): un nome e l'utente dell'ERP per cui agisce. La chiave (`erp_…`) si vede **una volta**; nel database c'è solo il suo SHA-256 (`api_token`), quindi una copia del database non la rivela.
- Per un servizio si crea prima il suo account: `POST /api/users` (admin), nella stessa pagina («New account for a service»). È un `viewer`, con le regole che gli servono nel REGISTRY.
- Una richiesta con `Authorization: Bearer <chiave>` è di quell'utente, con il suo ruolo e i suoi permessi, in ogni modo di accesso (Google o proxy). Una chiave sconosciuta o revocata è **401**. Revocare (`DELETE /api/tokens/:id`) vale dalla richiesta successiva; la riga resta, per lo storico.
- Da chiedere a IT: dietro il proxy dell'organizzazione, le richieste con `Authorization: Bearer` (e i moduli pubblici, `/forms/*` e `/api/registry/public/*`) devono arrivare all'app senza il login del proxy, e da un indirizzo di `PROXY_IPS`.
- Prove: `registry.routes.test.ts` (un servizio legge con il suo token, la chiave non esce mai nell'elenco, revocata smette subito, una chiave inventata è 401, un pm non vede i token).

## 14. Ruoli presi dalle anagrafiche

**Stato: fatto e provato** (21 novembre 2026). Regole e motivi in [anagrafiche.md](anagrafiche.md), §9.

- **Settings › Registry**: si sceglie per ogni permesso (può entrare, admin, User con le aree, Treasury, Sponsors) un gruppo della tabella delle persone, più il campo che dà i codici delle aree. Prima di accendere si vede l'anteprima.
- **Acceso**: dopo ogni modifica del registro, nella stessa transazione, il modulo `rolesync` crea gli account delle persone attive che non ci sono, aggiorna ruolo, aree, spunte e nome, e disattiva chi non è più attivo. Chi non è nel registro resta come prima; le email di `ADMIN_EMAILS` restano admin; se non restasse nessun admin attivo, gli admin di quel momento restano.
- La pagina **Users** mostra le persone gestite con l'etichetta «registry» e i comandi spenti; il server rifiuta di cambiarle (409).
- Prove: `registry.routes.test.ts` («the roles of the ERP from the registry»).
