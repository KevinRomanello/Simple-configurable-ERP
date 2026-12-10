# Le etichette: nomi e colori dei valori

**Stato: fatto (30 novembre e 1 dicembre 2026); ciò che resta è in fondo, «Da finire».** Un valore che si sceglie da una lista (metodo di pagamento, Voce, categoria…) o uno stato calcolato (Pending, To pay…) si mostra come **etichetta colorata**. I colori, e i nomi degli stati, li cambia **solo l'admin** (per ora; chi tiene una lista continua a cambiarne i nomi).

## Cosa si può cambiare

| Cosa | Dove | Che cosa |
| --- | --- | --- |
| categorie, aliquote IVA, Voci, metodi di pagamento, **conti** (dal 1 dicembre 2026), tipi di articolo, posti | nel loro **menù**, «Edit colours» (sotto), o nella loro lista di Settings, colonna **COLOUR** | il colore («No colour» = testo semplice) |
| **priorità**: ora una lista vera | Settings › Budget, «Priorities» | nomi, ordine (la prima è la più alta), aggiungere, togliere se non usata, colore |
| stati di una riga, di un pagamento, di un arrivo, di un inflow, cosa dà uno sponsor, «made» | Settings › App, «States» | nome e colore; i valori no, li calcola il sito |
| scelte dei campi delle anagrafiche | nel campo, «Their colours» | il colore (chi può cambiare la tabella) |

Non hanno etichetta: fornitori, sponsor, progetti, aree.

## I colori di partenza (1 dicembre 2026)

Ogni voce di una lista ha un colore **da subito**:

- **Voci, metodi di pagamento e conti** hanno quelli del foglio della tesoreria (migrazione `0049`, gli stessi valori in `modules/treasury/defaults.ts`). Per le Voci la regola del foglio: **una tinta per sezione, in tono chiaro se è un'entrata e in tono pieno se è un costo** (le sezioni di cui il foglio non ha movimenti seguono la stessa regola: entrate 4, 5 e 7). La migrazione scrive solo dove non c'è un colore, e dei conti cambia solo chi aveva ancora quello della `0048`: ciò che un admin ha scelto resta.
- **Le altre** (categorie, aliquote, tipi, posti, e le voci aggiunte dopo) ne prendono uno dal loro id (`startColor` in `labels.service.ts`): sempre lo stesso, diverso da quello della voce accanto, **senza salvarlo**.
- **«No colour» è una scelta**, e si salva (una riga di `label` senza colore). Per uno stato, invece, non scegliere rimette il colore di partenza («Default»).
- Le scelte dei campi delle **anagrafiche** senza un colore ne prendono uno dal loro posto nella lista (`startColor` in `core/palette.ts`, la stessa ruota del server; dal 9 dicembre 2026). Chi gestisce la tabella lo cambia nel campo o con «Edit colours» dal menù della cella; si salva nel campo.
- **Le tabelle delle anagrafiche** hanno un colore (tipo `registry-table`, dal 9 dicembre 2026): i collegamenti ai loro record sono etichette di quel colore. Parte dall'id; un admin lo cambia in Table settings › Table («Colour of its links»).

## «Edit colours»: il colore si cambia dal menù (1 dicembre 2026)

In fondo a **ogni menù con etichette** (le caselle del registro, i moduli, la griglia del budget, i filtri) un admin ha **«Edit colours»**: il menù resta aperto, e cliccando una voce si aprono i suoi colori invece di sceglierla. Il colore si salva subito e cambia ovunque; «Done» torna a scegliere. Chi non è admin non lo vede. Con la **tastiera** i colori si cambiano in Settings.

Non c'è niente da fare menù per menù: la scelta (`Choice` di `core/SearchSelect`) porta con sé come si cambia il suo colore (`recolor`), e gliela mettono `labels.choice` e `labels.fixed` quando la persona è un admin. `SearchSelect` non sa cosa siano le etichette.

Nel **registro** l'etichetta è larga quanto la cella, come nel foglio.

I **conti** del registro erano uno stato (`fixed`, nome e colore in «States»); dal 1 dicembre 2026 sono una lista di Settings › Register ([registro-di-cassa.md](registro-di-cassa.md), §4 «I conti»): il tipo `account` dichiara `refs` (id del conto → la sua chiave, che tengono i movimenti), il colore si tiene sull'id come per ogni lista, e il nome è quello della lista. La migrazione `0048` ha portato i colori di partenza (verde, blu, viola) e un nome cambiato in «States» nelle righe nuove.

## Come funziona

- **Palette**: venti colori con nome (`LABEL_COLORS` in `platform.public.ts`): dodici chiari e gli **otto toni pieni** (`deep-…`), ognuno con fondo e testo in `theme/tokens.css` per chiaro e scuro; `tokens.test.ts` controlla il contrasto (4,5:1). Rosso, arancio, ambra, verde, petrolio, blu e viola hanno **gli stessi codici del foglio**, chiari e pieni; il grigio è il neutro tinto del sito; lime e porpora sono stati spostati perché erano troppo vicini a due colori del foglio. Nel tema scuro il tono pieno è quello **chiaro** (così resta quello che si nota di più), e quello chiaro resta tenue. È la scelta dell'utente («colorati come nel excel») al posto di una palette di Figma, che non ne ha una per le etichette. Niente colori liberi.
- **Server**: ogni proprietario dichiara i suoi valori (`labelKinds` nel suo contratto): `fixed` per gli stati, con nome e colore di partenza; una lista dichiara `refs`, le sue voci per id con ciò che tengono le righe che le usano: l'id stesso (`labelIds`), o il nome della categoria, l'aliquota, la chiave del conto. Il nucleo tiene solo ciò che l'admin ha cambiato, nella tabella `label` (`kind`, `key`, `name`, `color`; migrazione `0046`, con storico e Ctrl+Z). `GET /api/labels` per tutti, senza i nomi delle liste (un viewer non vede quelle del registro); `PUT /api/labels/:kind/:key` per l'admin. Un modulo spento non mostra le sue. `GET /api/labels` dà **tutte** le voci delle liste, con il loro colore. Cancellata una voce di lista, il suo colore resta e non viene mostrato.
- **Priorità**: tabella `priority` del budget (`priorities.service.ts`, `/api/budget/settings/priorities`); le righe ne tengono il nome, che cambia con lei. Il motore prende l'ordine da `lookups.priorities`.
- **Sito**: `LabelsProvider` (`platform/labels.tsx`) legge le etichette una volta; `<Label kind value name>` mostra un valore, `labels.choice`, `labels.fixed` e `choicesWithNone` danno le scelte di una lista; `Tag` (`core/`) è l'etichetta disegnata. I menù con colori sono `SearchSelect`, perché quelli del sistema non li mostrano. Le anagrafiche tengono il colore nella scelta: un vecchio `#rrggbb` diventa il colore della palette più vicino (`core/palette.ts`).

## Come si aggiunge un tipo di etichetta

Una `contracts.declare(labelKinds, …)` nel contratto del proprietario, `<Label kind="…">` dove si mostra, e `colorColumn("…")` nella sua lista di Settings. Gli stati compaiono da soli in «States».

## Visto facendo

- Il Download toglieva dalle tabelle **tutti i pulsanti**, quindi anche le caselle che si modificano con un clic (`EditCell`): l'Excel di CASH REGISTER usciva senza data, descrizione, Voce, metodo e importi. Corretto in `core/export/table.ts` (da riprovare scaricando un file).
- Modificare un campo a scelta delle anagrafiche perdeva i colori delle scelte: ora restano.

## Da finire

- **I menù ancora di sistema.** Un `<select>` non può mostrare colori: restano così quelli che scelgono un valore con l'etichetta in `CategoryVoci.tsx` (Voce), `ItemTypesPanel.tsx` (categoria e tipo), `BuildForm.tsx` (posto), `CashImport.tsx` (Voci, metodi e conti sconosciuti), `FormBuilder.tsx` e `ViewTools.tsx` (scelte). Quelli tecnici (periodo, ordinamento, ruolo, formato…) vanno bene così: non sono dati.
- **Non provato nel browser:** un salvataggio vero di un colore (le risposte erano finte; le prove dell'API lo coprono), PENDING, l'inventario e le anagrafiche con i colori nuovi, il Download.
