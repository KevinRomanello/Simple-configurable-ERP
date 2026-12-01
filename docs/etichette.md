# Le etichette: nomi e colori dei valori

**Stato: 30 novembre 2026, codice scritto; restano delle prove nel browser e dei documenti (in fondo, «Da finire»).** Un valore che si sceglie da una lista (metodo di pagamento, Voce, categoria…) o uno stato calcolato (Pending, To pay…) si mostra come **etichetta colorata**. I colori, e i nomi degli stati, li cambia **solo l'admin** (per ora; chi tiene una lista continua a cambiarne i nomi).

## Cosa si può cambiare

| Cosa | Dove | Che cosa |
| --- | --- | --- |
| categorie, aliquote IVA, Voci, metodi di pagamento, **conti** (dal 1 dicembre 2026), tipi di articolo, posti | nella loro lista di Settings, colonna **COLOUR** | il colore («No colour» = testo semplice) |
| **priorità**: ora una lista vera | Settings › Budget, «Priorities» | nomi, ordine (la prima è la più alta), aggiungere, togliere se non usata, colore |
| stati di una riga, di un pagamento, di un arrivo, di un inflow, cosa dà uno sponsor, «made» | Settings › App, «States» | nome e colore; i valori no, li calcola il sito |
| scelte dei campi delle anagrafiche | nel campo, «Their colours» | il colore (chi può cambiare la tabella) |

Non hanno etichetta: fornitori, sponsor, progetti, aree.

I **conti** del registro erano uno stato (`fixed`, nome e colore in «States»); dal 1 dicembre 2026 sono una lista di Settings › Register ([registro-di-cassa.md](registro-di-cassa.md), §4 «I conti»): il tipo `account` dichiara `refs` (id del conto → la sua chiave, che tengono i movimenti), il colore si tiene sull'id come per ogni lista, e il nome è quello della lista. La migrazione `0048` ha portato i colori di partenza (verde, blu, viola) e un nome cambiato in «States» nelle righe nuove.

## Come funziona

- **Palette**: dodici colori con nome (`LABEL_COLORS` in `platform.public.ts`), ognuno con fondo e testo in `theme/tokens.css` per chiaro e scuro; `tokens.test.ts` controlla il contrasto (4,5:1; oggi almeno 6,8). Niente colori liberi.
- **Server**: ogni proprietario dichiara i suoi valori (`labelKinds` nel suo contratto): `fixed` per gli stati, con nome e colore di partenza; una lista dichiara al più `refs`, cioè che cosa tengono le righe che la usano quando non è l'id (il nome della categoria, l'aliquota). Il nucleo tiene solo ciò che l'admin ha cambiato, nella tabella `label` (`kind`, `key`, `name`, `color`; migrazione `0046`, con storico e Ctrl+Z). `GET /api/labels` per tutti, senza i nomi delle liste (un viewer non vede quelle del registro); `PUT /api/labels/:kind/:key` per l'admin. Un modulo spento non mostra le sue. Cancellata una voce di lista, il suo colore resta e non viene mostrato.
- **Priorità**: tabella `priority` del budget (`priorities.service.ts`, `/api/budget/settings/priorities`); le righe ne tengono il nome, che cambia con lei. Il motore prende l'ordine da `lookups.priorities`.
- **Sito**: `LabelsProvider` (`platform/labels.tsx`) legge le etichette una volta; `<Label kind value name>` mostra un valore, `labels.choice`, `labels.fixed` e `choicesWithNone` danno le scelte di una lista; `Tag` (`core/`) è l'etichetta disegnata. I menù con colori sono `SearchSelect`, perché quelli del sistema non li mostrano. Le anagrafiche tengono il colore nella scelta: un vecchio `#rrggbb` diventa il colore della palette più vicino (`core/palette.ts`).

## Come si aggiunge un tipo di etichetta

Una `contracts.declare(labelKinds, …)` nel contratto del proprietario, `<Label kind="…">` dove si mostra, e `colorColumn("…")` nella sua lista di Settings. Gli stati compaiono da soli in «States».

## Visto facendo

- Il Download toglieva dalle tabelle **tutti i pulsanti**, quindi anche le caselle che si modificano con un clic (`EditCell`): l'Excel di CASH REGISTER usciva senza data, descrizione, Voce, metodo e importi. Corretto in `core/export/table.ts` (da riprovare scaricando un file).
- Modificare un campo a scelta delle anagrafiche perdeva i colori delle scelte: ora restano.

## Da finire

- Nel browser: il menù di una casella del registro, la griglia del budget, TO PAY, PENDING, inventario, anagrafiche, il tema chiaro, il telefono, un salvataggio vero di un colore, il Download.
- Documenti: [impostazioni.md](impostazioni.md), [schema-database.md](schema-database.md), [stile-interfaccia.md](stile-interfaccia.md), [collaudo.md](collaudo.md), i conteggi delle prove in [avvio.md](avvio.md).
- Una prova per `labelsOf` nel sito.
