# Integrazione continua (CI) su GitHub

**A cosa serve.** A ogni modifica caricata su GitHub, un computer di GitHub rifà da zero i controlli che faresti a mano: se qualcosa si rompe, lo vedi subito sulla pagina della modifica (una spunta verde o una croce rossa), prima che arrivi in produzione. È un'assicurazione contro "sul mio computer funzionava".

**Dove.** `.github/workflows/ci.yml`. Non serve nessun segreto e non pubblica né mette online niente: controlla soltanto.

## Quando parte

- a ogni **push su `main`**;
- a ogni **pull request**;
- se fai due push di fila sullo stesso ramo, il controllo vecchio viene annullato (non ha senso finirlo).

## Cosa controlla

**Job 1 — "Types, tests and build"** (su una macchina Linux pulita, con un PostgreSQL 16 acceso accanto):

| Passo | Cosa fa | Se fallisce |
| --- | --- | --- |
| Install dependencies | `pnpm install --frozen-lockfile`: installa esattamente le versioni di `pnpm-lock.yaml` | hai cambiato `package.json` senza aggiornare il lockfile: lancia `pnpm install` e committa `pnpm-lock.yaml` |
| Audit dependencies | `pnpm audit --prod --audit-level=high`: vulnerabilità note in ciò che va in produzione (gli strumenti di sviluppo restano fuori; solo "high" o peggio ferma la build) | aggiorna la dipendenza o, se non c'è ancora una versione corretta, aggiungi un `override` in `pnpm-workspace.yaml` e annotalo |
| Type check | `pnpm typecheck`: i tipi di tutto il codice, anche delle prove (`apps/api/test`, `apps/e2e`) | c'è un errore di tipo: lo stesso comando lo mostra in locale |
| Lint | `pnpm lint` (Biome, `biome.jsonc`): gli errori che i tipi non vedono (promesse non aspettate, `.only` nelle prove, import inutili); gli avvisi (accessibilità da rivedere, dipendenze degli effetti) restano nel log e non fermano | lancia `pnpm lint` in locale: ogni segnalazione dice il file, la riga e come si corregge |
| Tests with coverage | `pnpm coverage`: le prove dei due motori, dell'API (con il database) e del sito, con quanto codice toccano; sotto la soglia di un pacchetto si ferma ([collaudo.md](collaudo.md), «Quanto coprono le prove») | un test è rosso, o una modifica ha aggiunto codice senza prove: lancia `pnpm coverage` in locale e guarda il rapporto in `coverage/index.html` del pacchetto |
| Tests of the importer | `pnpm --filter @erp/import-xlsx test` | come sopra |
| Build the web app | `pnpm --filter @erp/web build`: il sito compilato per la produzione | un import sbagliato o un errore che il server di sviluppo tollerava |

**Job 2 — "Tests in the browser"** (dal 13 dicembre 2026): installa Chromium, Firefox e WebKit e lancia le prove di `apps/e2e` (Playwright, [collaudo.md](collaudo.md), «Le prove nel browser»), che fanno partire da sole l'API e il sito su un database tutto loro. Se fallisce, il rapporto con la traccia di ogni passo è fra gli *artifacts* della corsa (`playwright-report`), da aprire con `npx playwright show-trace`.

**Job 3 — "Backup and restore"** (dal 13 dicembre 2026): accende il database dello stack di sviluppo, lo riempie (migrazioni, dati di base e dimostrativi) e lancia `tools/backup/full-check.sh`: un backup, la prova di ogni mese, poi il database cancellato e ripristinato dalla copia, con i permessi dell'utente dell'API rifatti e ogni tabella confrontata ([backup.md](backup.md)). Se fallisce, gli script di backup o la procedura di ripristino non funzionano più.

**Job 4 — "Docker image and Compose file"**:

| Passo | Cosa fa |
| --- | --- |
| The Compose file is valid | `docker compose config --quiet` sul `docker-compose.yml` |
| The image builds | `docker build .`: il `Dockerfile` funziona con il lockfile attuale |
| The production Compose file is valid | `docker compose -f docker-compose.prod.yml config` con `.env.prod.example` |
| The production images build | `Dockerfile.prod`, gli stadi `api` e `web`: non si caricano, ma un errore si vede prima di fare il tag ([rilascio.md](rilascio.md)) |

I quattro job girano in parallelo. A parte, **ogni lunedì** (e a mano da *Actions → Mutation testing → Run workflow*) gira `.github/workflows/mutation.yml`: la *mutation testing* dei due motori, troppo lenta per ogni push; fallisce sotto il punteggio minimo e lascia i rapporti fra gli *artifacts* ([collaudo.md](collaudo.md), «Quanto sono buone le prove»). In più **Dependabot** (`.github/dependabot.yml`) apre ogni settimana una pull request con gli aggiornamenti di npm, delle azioni di GitHub e del `Dockerfile`. I test del database usano `DATABASE_OWNER_URL` (il proprietario: crea il database di prova e l'utente limitato con cui poi gira tutta la suite); la riconciliazione col foglio (`pnpm reconcile`) **non** gira in CI, perché dipende da `fonti/` (dati reali, mai su GitHub).

## Provarlo in locale

Gli stessi passi del job 1, dalla cartella principale e con il database acceso (`docker compose up -d db`):

```bash
pnpm install --frozen-lockfile
```

```bash
pnpm typecheck
```

```bash
pnpm test
```

```bash
pnpm --filter @erp/web build
```

**Se in CI fallisce un test che in locale passa**, quasi sempre i test dipendono dall'ordine dei file (tutti usano lo stesso database e l'ordine cambia da un computer all'altro). Per provocarlo in locale si mescola l'ordine, scegliendo il seme:

```bash
pnpm --filter @erp/api exec vitest run --sequence.shuffle.files --sequence.seed=2
```

Con semi diversi (1, 2, 3…) il difetto si ripete finché non si corregge; un test deve toccare solo le righe che ha creato.

Prima della consegna, i passi sono stati eseguiti in una copia del progetto **senza** `node_modules`, `.env` e `fonti/` (come un computer nuovo), tutti verdi. Il workflow è stato controllato con `actionlint`, l'analizzatore ufficiale dei file di GitHub Actions. Il primo vero esito è quello del primo push.

## Come leggere un fallimento

Sulla pagina del commit o della pull request, accanto alla croce rossa c'è "Details": mostra i passi in ordine e il log di quello fallito. Nove volte su dieci l'errore è lo stesso che otterresti lanciando in locale il comando di quel passo.

## Cosa non c'è (ancora)

- **Rilascio automatico** (CD): quando avremo il server si sceglierà tra rilascio manuale e automatico; vedi [produzione.md](produzione.md).
- **Più prove nel browser**: oggi sono i percorsi principali (job 2); i salvataggi nella griglia del budget e del registro di cassa sono ancora provati a mano.
- **Aggiornamento automatico delle azioni** (`actions/checkout@v4`, ecc.): si può attivare con Dependabot; per ora le versioni sono fisse.
- Si può **proteggere `main`**: su GitHub, *Settings → Branches → Branch protection rule*, "Require status checks to pass" scegliendo i due job, così non si può unire una modifica con la CI rossa.
