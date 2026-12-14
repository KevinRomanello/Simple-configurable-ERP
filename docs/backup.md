# Backup e ripristino: la procedura

Stato al 13 dicembre 2026: **gli script ci sono e sono provati sul database di sviluppo; sul server vanno attivati** quando il server ci sarà. Requisiti S70–S73 di [sicurezza.md](sicurezza.md).

## 1. Cosa c'è

| File | Cosa fa |
| --- | --- |
| `tools/backup/backup.sh` | la copia di ogni notte: `pg_dump` dentro il contenitore del database, cifrata con una chiave (AES-256), **ricontrollata** (si decifra e `pg_restore --list` la deve leggere tutta), tenuta qui per 14 giorni e copiata fuori dal server. Se qualcosa va storto si ferma, toglie il file a metà e avvisa |
| `tools/backup/full-check.sh` | tutto il percorso, su un database che si può buttare: il backup, la prova di ogni mese, poi il database **cancellato** e ripristinato dalla copia come al §5, i permessi dell'utente dell'API rifatti, ogni tabella confrontata con com'era prima e una lettura come utente dell'API. Parte solo con `ALLOW_DROP=yes`; lo usa la CI a ogni modifica ([ci.md](ci.md)). **Mai su un server con dati veri** |
| `tools/backup/restore-check.sh` | la prova di ogni mese: ripristina una copia (l'ultima, o quella indicata) in un database a parte, `erp_restore_check`, confronta le righe tabella per tabella con il database vero e poi lo cancella. Il database vero è solo letto |

Il database contiene **tutto**: dati, storico, immagini e schede PDF dell'inventario, file di REGISTRY. Un solo `pg_dump` basta.

## 2. Le impostazioni

Variabili d'ambiente degli script:

| Variabile | Obbligatoria | Cosa è |
| --- | --- | --- |
| `BACKUP_KEY_FILE` | sì | il file con la chiave (una riga: `openssl rand -base64 48 > erp-backup.key`, poi `chmod 600`). **Senza la chiave le copie non servono a niente**: una copia della chiave va tenuta lontano dal server (il gestore di password della squadra) |
| `BACKUP_DIR` | no | dove tenere le copie sul server; `./backups` se non c'è |
| `BACKUP_KEEP` | no | quanti giorni tenerle sul server; 14 se non c'è |
| `BACKUP_COPY` | **sì in produzione** | il comando che copia il file fuori dal server; il file è `"$1"`. Per esempio `rclone copy "$1" remoto:erp-backups` (uno storage compatibile S3, un altro servizio di archiviazione…) o `scp "$1" backup@altro-computer:erp/`. **Una copia solo sullo stesso server non è un backup**: senza questa variabile lo script lo dice a ogni corsa |
| `BACKUP_PING_URL` | consigliata | l'indirizzo di un servizio di controllo da chiamare a ogni backup riuscito (`…/fail` quando fallisce). Il servizio avvisa per mail o Telegram quando un backup fallisce **o non arriva**. Va bene qualunque servizio di questo tipo |
| `COMPOSE` | no | il comando di Docker Compose; `docker compose` se non c'è. Con un file dal nome diverso: `COMPOSE="docker compose -f docker-compose.prod.yml"` |

## 3. Attivarlo sul server (una volta)

1. Copia `tools/backup/backup.sh` e `tools/backup/restore-check.sh` nella cartella dello stack (accanto a `docker-compose.yml` e `.env`).
2. Crea la chiave e salvane una copia nel gestore di password della squadra.
3. Prepara la copia fuori dal server (`rclone config` o una chiave SSH verso l'altro computer) e scegli `BACKUP_COPY`.
4. Crea il controllo nel servizio di avvisi (un backup al giorno, con un'ora di tolleranza) e scegli `BACKUP_PING_URL`.
5. Lancia `backup.sh` a mano una volta, poi `restore-check.sh`: devono finire con `backup ok` e `ok: the backup restores`.
6. Mettilo nel cron di root, di notte:
   ```
   15 3 * * *  cd /srv/erp && BACKUP_KEY_FILE=/root/erp-backup.key BACKUP_COPY='rclone copy "$1" remoto:erp-backups' BACKUP_PING_URL=https://… ./backup.sh >> backups/backup.log 2>&1
   ```
7. Prova il ripristino completo (§5) **una volta prima di andare online**, su una copia dello stack.

Ogni rilascio fa anche un backup prima di aggiornare ([produzione.md](produzione.md), §5.5): basta lanciare `backup.sh` a mano.

## 4. La prova di ogni mese

```bash
BACKUP_KEY_FILE=/root/erp-backup.key ./restore-check.sh
```

Stampa una riga per tabella: le righe nella copia, le righe adesso, e «changed since the backup» dove sono diverse. Le differenze sono normali per le tabelle che cambiano dopo la copia (lo storico, i movimenti del giorno). Una tabella con **molte meno righe** nella copia, o una tabella che manca, è un problema: in quel caso lo script finisce con `FAILED`. Una copia che non si decifra (chiave sbagliata) o non si ripristina ferma lo script con un errore.

Una volta all'anno conviene provare anche una copia presa **da fuori** (dallo storage remoto), non quella del server: è quella che servirà se il server si perde.

## 5. Ripristinare davvero

Quando il database è perso o rovinato (una migrazione andata male, un volume perso, un server nuovo).

1. Ferma l'app: `docker compose stop api web`.
2. Un database vuoto:
   - server nuovo o volume perso: `docker compose up -d db` (nasce vuoto);
   - database rovinato: `docker compose exec -T db sh -c 'dropdb -U "$POSTGRES_USER" "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'`.
3. Ripristina la copia scelta:
   ```bash
   openssl enc -d -aes-256-cbc -pbkdf2 -pass file:/root/erp-backup.key -in backups/erp-AAAAMMGG-HHMMSS.dump.enc \
     | docker compose exec -T db sh -c 'pg_restore --exit-on-error --no-owner --no-privileges -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
   ```
4. Riavvia tutto: `docker compose up -d`. Il passo `setup` ridà all'utente dell'API (`erp_app`) i suoi permessi (`db:roles`) e applica le migrazioni più nuove della copia, se il codice è più nuovo.
5. Controlla `https://<erp>/api/health` e apri due pagine a caso (HOME, CASH REGISTER).

Si perdono le modifiche fatte dopo la copia: **al massimo un giorno** con la copia notturna (S73).

## 6. Prove fatte (13 dicembre 2026, database di sviluppo)

- `backup.sh`: copia di 2,0 MB, ricontrollata, copiata con `BACKUP_COPY`; file leggibili solo dal proprietario.
- `restore-check.sh`: 60 tabelle ripristinate, righe identiche al database vero; il database di prova cancellato alla fine.
- Errori: con la chiave sbagliata la prova si ferma («bad decrypt»); con il database spento il backup si ferma, dice `backup FAILED` e non lascia file a metà.
- Le copie e la chiave di prova sono state cancellate.

**Il ripristino completo del §5** (13 dicembre 2026, dopo), con `full-check.sh` su un database a parte riempito con i dati di base e quelli dimostrativi: database cancellato, copia ripristinata, `db:migrate` e `db:roles`, 60 tabelle con le stesse righe e l'utente dell'API che legge di nuovo. Provato anche che la prova se ne accorge se i permessi non vengono rifatti («the API's user cannot read») e che senza `ALLOW_DROP=yes` non parte. Gira in CI a ogni modifica.

**Non provato:** la copia verso uno storage vero e il servizio di avvisi (dipendono dal server); il ripristino sul server vero resta il punto 7 del §3, da fare una volta prima di andare online.

## 7. L'avviso se l'app è giù

Il backup avvisa da solo (`BACKUP_PING_URL`). Per sapere se l'app è giù serve un controllo da fuori che chiami `/api/health` ogni pochi minuti. Dietro il proxy di accesso quell'indirizzo è chiuso dal login: va chiesto a chi gestisce il proxy di lasciarlo passare (come gli indirizzi pubblici dei moduli, [produzione.md](produzione.md), A7) o di usare il suo controllo. `/api/health` dice solo se l'API e il database rispondono, nessun dato.
