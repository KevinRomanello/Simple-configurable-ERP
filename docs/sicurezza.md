# Sicurezza: obiettivi, requisiti, prove e cosa manca

Stato al 13 dicembre 2026. Questo è **il** documento della sicurezza: obiettivi, requisiti con il loro stato, le prove che li controllano e i loro risultati, e cosa non c'è. [produzione.md](produzione.md) dice come si mette online e rimanda qui per la sicurezza; [collaudo.md](collaudo.md) racconta i giri di prova giorno per giorno.

Non seguiamo uno standard da certificare (ISO 27001, SOC 2…): non ce lo chiede nessuno. Prendiamo da quelli conosciuti solo ciò che serve a un'app interna di una squadra: i controlli di **OWASP ASVS livello 1** per l'applicazione, il **GDPR** per i dati personali (vale per legge anche per un'associazione), backup e ripristino come in una *production readiness review*.

## 1. Obiettivi

**Cosa proteggiamo**

| Cosa | Perché conta |
| --- | --- |
| I soldi della squadra: budget, registro di cassa, pagamenti | un numero sbagliato o cambiato di nascosto porta a decisioni sbagliate e a conti che non tornano |
| I dati personali di REGISTRY: codici fiscali, documenti, indirizzi, coordinate bancarie, elenco dei soci, candidature | sono di persone vere; perderli o mostrarli a chi non deve è un danno per loro e un obbligo di legge per noi |
| La storia delle modifiche | deve dire chi ha fatto cosa, e nessuno deve poterla riscrivere |
| La disponibilità | se l'app si ferma la squadra torna al foglio; se i dati si perdono, si perdono |

**Da chi**

| Chi | Cosa può tentare |
| --- | --- |
| Chiunque su Internet | i soli ingressi aperti: moduli pubblici, viste pubbliche, `/ext/` con un token; tentare di entrare, mandare spam, bloccare il server |
| Un membro con un account | vedere o cambiare più di quanto il suo ruolo permette (un viewer che scrive, un pm che tocca un'altra area, un gruppo che vede i campi nascosti) |
| Un token o un servizio esterno (automazioni, bot) compromesso | agire come l'utente del token, finché non lo si revoca |
| Un errore nostro | una migrazione o un import che rovina i dati, un volume del database perso |

**Cosa accettiamo** (rischi consapevoli): un admin dell'ERP vede e può tutto; chi gestisce una tabella di REGISTRY sceglie dove vanno i suoi webhook e vede tutti i campi; un server solo, senza ridondanza (se si ferma, si aspetta il ripristino).

## 2. Requisiti e stato

Stato: **fatto** (con la prova che lo controlla), **parziale**, **manca**. Le sigle `S…` servono a citarli.

### Accesso e identità

| # | Requisito | Stato | Come si controlla |
| --- | --- | --- | --- |
| S1 | Si entra solo dietro il proxy di accesso dell'organizzazione (mail nell'intestazione `X-Email`, accettata solo dagli indirizzi di `PROXY_IPS`) o con Google ristretto al dominio della squadra | fatto | `proxy-login.routes.test.ts`, `proxy.test.ts`, `google.test.ts`, `auth.routes.test.ts` |
| S2 | Cookie di sessione `HttpOnly`, `SameSite=Lax`, `Secure` con HTTPS; JWT di 24 ore | fatto | `auth.routes.test.ts` |
| S3 | Le scritture controllano l'`Origin` (CSRF) | fatto | `proxy-login.routes.test.ts`, `auth.routes.test.ts` |
| S4 | Una persona disattivata non entra, anche se il proxy di accesso la lascia passare | fatto | `proxy-login.routes.test.ts` |
| S5 | Il login di sviluppo non può restare acceso in produzione (il server non parte) | fatto | `auth-config.test.ts` |
| S6 | Limite di richieste: 1.200 al minuto per indirizzo, 10 sull'accesso | fatto | `security.test.ts` |
| S7 | Due fattori | fuori dall'app | li impone il servizio di accesso dell'organizzazione |

### Permessi

| # | Requisito | Stato | Come si controlla |
| --- | --- | --- | --- |
| S10 | I ruoli (`admin`, `pm` per area, `viewer`) e le spunte Treasury e Sponsors valgono **nel server**, mai solo nascondendo pulsanti | fatto | `roles.test.ts`, test delle rotte di ogni modulo |
| S11 | REGISTRY: regole per tabella, gruppo, proprio record, solo i record di un filtro; campi nascosti e in sola lettura, anche nell'export, nello storico, nei filtri e nella ricerca | fatto | `registry.routes.test.ts` («without rules only the admins…», «a group edits some fields only…», «a rule only on some records…»), `registry.test.ts` nel motore |
| S12 | Un modulo spento risponde 404 e gli altri non lo interrogano | fatto | `appmodules.routes.test.ts`, `combinations.routes.test.ts` |
| S13 | Le prove dei permessi nel browser con un viewer e un pm veri | fatto | `apps/e2e/tests/roles.spec.ts` (Playwright, in CI) |

### Input e iniezioni

| # | Requisito | Stato | Come si controlla |
| --- | --- | --- | --- |
| S20 | Ogni input passa da Zod (tipi, lunghezze massime, campi sconosciuti scartati: niente *mass assignment*) | fatto | `security.test.ts` («never accepts free text without a maximum length», «ignores fields that are not part of the input») |
| S21 | Nessuna SQL injection: solo query di Drizzle con parametri, niente `sql.raw`; REGISTRY non costruisce SQL dai filtri (filtra in memoria) | fatto | `security.test.ts` (controllo del codice e 8 payload classici in ogni campo di testo, 17 richieste ostili) |
| S22 | Nessuna risposta 500 a un input ostile | fatto | `security.test.ts`, `robustness.test.ts` |
| S23 | I testi entrano nella pagina solo come testo (React), il messaggio di accesso è una parola tradotta dal sito | fatto | `security.test.ts`, revisione |
| S24 | Le espressioni regolari scritte da persone (i controlli dei moduli, `REGEX_*` nelle formule, il cui pattern può venire perfino da un valore scritto in un modulo pubblico) non possono bloccare il server (ReDoS) | fatto | `slowPattern` in `packages/registry/src/pattern.ts` rifiuta i pattern con una ripetizione (o una parte facoltativa, `?`) dentro una ripetizione, una scelta ripetuta o un riferimento all'indietro: al salvataggio di un modulo e a ogni esecuzione. `pattern.test.ts` (pattern comuni accettati, pericolosi rifiutati, una formula con un pattern pericoloso finisce subito), `registry.routes.test.ts`, e `properties.test.ts`: migliaia di pattern generati da una piccola grammatica, nessuno di quelli accettati è lento. Quella prova ha trovato un buco del controllo (`(a?a?)+a$`, 73 secondi su 20 caratteri, era accettato), corretto il 13 dicembre 2026 |
| S25 | Le formule di REGISTRY e dei controlli dei moduli girano nel motore delle formule, mai come codice JavaScript | fatto | `formula.test.ts` |

### Ingressi aperti

| # | Requisito | Stato | Come si controlla |
| --- | --- | --- | --- |
| S30 | I moduli pubblici scrivono solo i loro campi, con le regole dei campi; un doppione è rifiutato | fatto | `registry.routes.test.ts` («a public application…») |
| S31 | I file dei moduli: numero, dimensione e tipo controllati, e mostrati solo se sono davvero quello che dicono | fatto | `registry.routes.test.ts` («files come with the form…») |
| S32 | Le viste pubbliche mostrano solo i campi visibili, con password facoltativa nell'intestazione (mai nell'indirizzo) | fatto | `registry.routes.test.ts` («a shared view is open to anybody…») |
| S33 | I token dei servizi agiscono come il loro utente e si revocano subito; arrivano solo da `/ext/`, senza intestazione della mail | fatto | `registry.routes.test.ts` («a service acts with a token…»); Caddy provato a mano ([produzione.md](produzione.md), A7) |
| S34 | I webhook sono firmati (HMAC) | fatto | `registry.routes.test.ts` («tell n8n after a change, signed…») |
| S35 | Un limite di invii sui moduli pubblici (spam) e sui tentativi di password delle viste pubbliche | fatto | 20 al minuto per indirizzo, a parte dal resto dell'API (`core/security.ts`); `open-doors.routes.test.ts` |
| S36 | Prove con input ostili anche sugli ingressi aperti (moduli, viste pubbliche, token), come per le rotte interne | fatto | `open-doors.routes.test.ts`: testi ostili che restano testi, campi fuori dal modulo ignorati, tipi sbagliati, id fuori misura, file non validi, *prototype pollution*, corpo non JSON, password sbagliate, parametri ignorati dalle viste pubbliche, token falsi o malformati; mai una risposta 500 |

### Dati personali (GDPR)

| # | Requisito | Stato | Come si controlla |
| --- | --- | --- | --- |
| S40 | Si vede solo ciò che serve: campi nascosti per gruppo (S11) | fatto | vedi S11 |
| S41 | **Cancellare davvero una persona** quando lo chiede: oggi lo storico conserva i valori vecchi, quindi cancellare un record non lo cancella | **manca** | §5: «anonimizza» che pulisce anche lo storico |
| S42 | Per quanto tempo si tengono i dati (per esempio le candidature rifiutate) | **manca** | decisione della squadra, poi una pulizia automatica |
| S43 | L'informativa sui moduli pubblici | **manca** | oggi solo se qualcuno aggiunge la casella a mano |
| S44 | Il registro dei trattamenti e chi ne risponde | **manca** | è un documento della squadra, non codice |
| S45 | Membri dell'ERP: solo nome e mail; chi lascia si disattiva (lo storico resta leggibile) | fatto | `auth.routes.test.ts`, `proxy-login.routes.test.ts` |

### Storico

| # | Requisito | Stato | Come si controlla |
| --- | --- | --- | --- |
| S50 | Ogni modifica è nello storico, scritta da un trigger del database, che l'utente dell'API non può spegnere né scrivere | fatto | `app-role.test.ts`, `audit.routes.test.ts` |
| S51 | Lo storico di REGISTRY e dei token non si mostra a chi non è admin, se non per i campi che vede | fatto | `registry.routes.test.ts` |

### Segreti, server e dipendenze

| # | Requisito | Stato | Come si controlla |
| --- | --- | --- | --- |
| S60 | L'API si collega come `erp_app`, che non cambia la struttura e non è superutente | fatto | `app-role.test.ts` |
| S61 | Intestazioni di sicurezza dell'API (helmet, CSP `default-src 'none'`, `no-store`) e delle pagine (CSP, HSTS, da Caddy) | fatto | `security.test.ts`; Caddy provato sul sito compilato ([rilascio.md](rilascio.md)) |
| S62 | Immagini di produzione senza strumenti di sviluppo; l'API gira come `node`, non `root` | fatto | [rilascio.md](rilascio.md) |
| S63 | Dipendenze senza avvisi alti: `pnpm audit --prod --audit-level=high` in CI, Dependabot ogni settimana | fatto | CI ([ci.md](ci.md)); ultimo esito: 1 avviso moderato (10 dicembre 2026) |
| S64 | Segreti veri solo nel `.env` del server (`chmod 600`), due password del database, `JWT_SECRET` lungo | manca (server da fare) | lista del primo avvio, [produzione.md](produzione.md) §5.3 |
| S65 | HTTPS ovunque, database senza porte pubbliche, SSH con chiavi, firewall, aggiornamenti automatici | manca (server da fare) | idem |
| S66 | `main` protetto su GitHub: non si unisce una modifica con la CI rossa | **manca**, da decidere | controllato il 13 dicembre 2026: non protetto. Lo attiva chi amministra il repository (*Settings → Branches → Add rule*, «Require status checks to pass», il job `checks`). **Attenzione:** con la protezione non si fa più `git push` diretto su `main` (i controlli devono passare prima): si lavora con un ramo e una pull request. Se si resta col push diretto, la CI avvisa dopo ma non blocca |
| S67 | Mai test o importer contro il database di produzione | regola | [produzione.md](produzione.md) §2 |

### Backup e ripristino

| # | Requisito | Stato | Come si controlla |
| --- | --- | --- | --- |
| S70 | Copia notturna del database intero (dati, immagini, PDF: sono tutti nel database), cifrata, ricontrollata, **fuori dal server** | pronto, da attivare sul server | `tools/backup/backup.sh`, provato il 13 dicembre 2026 ([backup.md](backup.md)) |
| S71 | Ripristino provato (una volta al mese) e procedura scritta | parziale | `tools/backup/restore-check.sh` provato (60 tabelle identiche); procedura in [backup.md](backup.md) §5, provata tutta (database cancellato, ripristinato, permessi rifatti, stesse righe) da `tools/backup/full-check.sh` in CI a ogni modifica; resta da farla una volta sul server vero |
| S72 | Un avviso se l'app è giù o se il backup non è riuscito | parziale | il backup chiama un servizio di avvisi (`BACKUP_PING_URL`); per l'app giù serve un controllo da fuori su `/api/health`, da concordare con chi gestisce il server ([backup.md](backup.md) §7) |
| S73 | Quanto si può perdere e in quanto si torna su: al massimo un giorno di dati (copia notturna), qualche ora per tornare | proposta | da confermare con la squadra |

## 3. Le prove e i loro risultati

| Prova | Cosa copre | Ultimo risultato |
| --- | --- | --- |
| `apps/api/src/security.test.ts` | codice senza scorciatoie SQL, lunghezze massime, payload ostili, intestazioni, limite di richieste | passa (13 dicembre 2026) |
| `apps/api/src/robustness.test.ts` | numeri e testi fuori misura, richieste simultanee, date estreme | passa |
| `apps/api/src/db/app-role.test.ts` | cosa l'utente dell'API non può fare | passa |
| prove dell'accesso (`platform/auth/*`) | proxy, Google, cookie, persone disattivate, ruoli | passano |
| prove di REGISTRY (`registry.routes.test.ts`, `parity.routes.test.ts`, `packages/registry`) | permessi per tabella, gruppo, record e campo; moduli pubblici, file, token, webhook | passano |
| `apps/api/src/modules/registry/open-doors.routes.test.ts` | gli ingressi aperti attaccati (S35, S36) | passa (13 dicembre 2026) |
| `packages/registry/src/pattern.test.ts` | i pattern che bloccherebbero il server (S24) | passa (13 dicembre 2026) |
| `pnpm audit` in CI | dipendenze | 1 moderato, nessun alto (10 dicembre 2026) |
| Tutta l'API | | 716 prove, 3 saltate (benchmark), 13 dicembre 2026; la prima corsa con le prove di mezzanotte corrette alle 00:30 (l'ora in cui prima due prove fallivano). `core/today.test.ts` controlla che nessun file usi il giorno UTC al posto di quello della squadra: ha trovato anche la scadenza dei link personali dei moduli, un giorno prima fra mezzanotte e l'una, corretta |

Le prove girano a ogni modifica in CI ([ci.md](ci.md)) e in locale ([avvio.md](avvio.md)).

## 4. Cosa non c'è, di proposito

- **Certificazioni** (ISO 27001, SOC 2), **NIS2/DORA**, **PCI-DSS**: non si applicano a una squadra senza pagamenti con carta e fuori dai settori critici.
- **Ridondanza** su più server, test di guasto (*chaos engineering*), un comitato che approva i rilasci: costi senza ritorno con un server e pochi utenti.
- **Un sistema di monitoraggio completo**: basta l'avviso di S72.
- **Test di penetrazione esterni**: dopo la passata ASVS, se la squadra lo ritiene utile.

## 5. Cosa si fa adesso, in ordine

1. ~~**Backup e ripristino**~~ (S70–S73): fatti gli script, la prova in locale e la procedura ([backup.md](backup.md)); restano l'attivazione sul server e il primo ripristino completo.
2. ~~**Le due prove instabili** di mezzanotte~~ (corrette, con la prova che lo impedisce); la protezione di `main` (S66) aspetta la decisione su come si lavora con git.
3. ~~**ReDoS e limite sui moduli pubblici** (S24, S35), le prove ostili sugli ingressi aperti (S36)~~: fatti il 13 dicembre 2026.
4. ~~**Una passata su OWASP ASVS livello 1**~~: fatta, §6; restano i punti parziali scritti lì.
5. ~~**Prove nel browser** (Playwright) con un viewer e un pm veri (S13)~~: fatte il 13 dicembre 2026.
6. **GDPR**: anonimizzare una persona anche nello storico (S41), la conservazione (S42), l'informativa (S43).

Le prestazioni hanno il loro documento: [prestazioni.md](prestazioni.md).

## 6. La passata su OWASP ASVS livello 1 (13 dicembre 2026)

ASVS 5.0 divide i controlli di sicurezza di un'applicazione in 17 capitoli. Questa è una passata **capitolo per capitolo**, sul codice e sulle prove, non una verifica voce per voce con un esito firmato: serve a sapere dove siamo e cosa manca.

| Capitolo | Esito | Su cosa si basa |
| --- | --- | --- |
| V1 Codifica e sanificazione | fatto | il sito scrive i testi solo come testo (React, nessun `innerHTML`); le query hanno sempre parametri (S21); le formule hanno un loro motore, mai `eval` (S25); l'export CSV antepone `'` alle celle che un foglio di calcolo eseguirebbe come formula (`csv.ts`) |
| V2 Validazione e logica | fatto | Zod su ogni input con lunghezze massime (S20); versioni per le modifiche contemporanee; limiti di richieste (S6, S35); i pattern lenti rifiutati (S24) |
| V3 Sicurezza del sito nel browser | fatto, da attivare | CSP, HSTS e `X-Frame-Options` dal proxy del sito (S61); cookie `HttpOnly`, `SameSite=Lax` (S2). HSTS vale solo con HTTPS sul server |
| V4 API | fatto | solo JSON; controllo dell'`Origin` sulle scritture (S3); un modulo spento risponde 404 (S12); nessun CORS aperto |
| V5 File | fatto | numero, dimensione e tipo controllati, e il contenuto deve essere quello dichiarato (S31); i file stanno nel database, mai in un percorso scelto da chi li manda; serviti come allegato e con `nosniff` |
| V6 Autenticazione | fatto (delegata) | l'accesso lo fa il proxy dell'organizzazione o Google (S1): l'app non tiene password di persone; il login di sviluppo non può restare acceso (S5); limite sui tentativi (S6). Le password delle viste pubbliche sono con `scrypt` |
| V7 Sessioni | parziale | con Google: JWT di 24 ore in un cookie `HttpOnly`; l'uscita toglie il cookie ma una copia rubata del token resta valida fino alla scadenza (è senza stato); una persona disattivata è fuori subito (S4). Con il proxy dell'organizzazione, il modo in uso, la sessione è del proxy |
| V8 Autorizzazione | fatto | tutto nel server, per ruolo, area, tabella, record e campo, con le prove (S10–S12); provati anche nel browser con viewer, User e admin (S13) |
| V9 Token autocontenuti | fatto | JWT firmati con algoritmo fissato (`HS256`) e destinatario controllato (`tokens.ts`) |
| V10 OAuth e OIDC | fatto | il login con Google controlla emittente, destinatario e dominio (`google.ts`); oggi è spento a favore del proxy |
| V11 Crittografia | fatto | `scrypt` per le password delle viste, HMAC-SHA256 per i link personali e i webhook, confronti a tempo costante, token dei servizi salvati solo come hash, backup cifrati (AES-256) |
| V12 Comunicazione sicura | da attivare | HTTPS dal proxy, sul server (S65) |
| V13 Configurazione | parziale | segreti solo da variabili d'ambiente; in produzione il server rifiuta il login di sviluppo e un utente del database superutente; errori senza dettagli interni («Internal error»). Da fare sul server: i segreti veri (S64) |
| V14 Protezione dei dati | parziale | `Cache-Control: no-store`, campi nascosti per gruppo (S40); mancano la cancellazione vera, la conservazione e l'informativa (S41–S43) |
| V15 Codice e architettura | fatto | audit delle dipendenze in CI e Dependabot (S63); prove di architettura sui confini dei moduli; nessun `eval` |
| V16 Log ed errori | parziale | ogni modifica dei dati è nello storico (S50); gli errori 500 sono registrati senza mostrarli. **Manca** un registro degli eventi di sicurezza (accessi rifiutati, permessi negati, troppi tentativi): oggi si vedono solo nei log grezzi del server |
| V17 WebRTC | non applicabile | l'app non lo usa |

**Cosa ne viene** (in ordine): i punti di S41–S43 (dati personali, passo 6 del §5); un registro degli eventi di sicurezza (V16), piccolo; la revoca delle sessioni di Google (V7) solo se Google torna a essere il modo in uso.

