# Da fare

Le cose decise o chieste ma non ancora fatte, in un posto solo. Le **decisioni** ancora da prendere stanno in [da-decidere.md](da-decidere.md); ciò che è scritto nel codice in attesa di diventare un'impostazione sta in [hardcoded-registry.md](hardcoded-registry.md). Quando una cosa è fatta si toglie da qui.

| Cosa | Perché | Da dove si parte |
| --- | --- | --- |
| **La vista compatta del budget configurabile** (chiesta il 30 novembre 2026): scegliere quali colonne mostra e in che ordine | oggi sono fisse per tutti (ITEM, BRAND, MODEL, QTY e OUTFLOW di EXPECTED e di ACTUAL, STATE) | `compactColumnIds()` in `apps/web/src/modules/budget/compactColumns.tsx`: restituisce l'elenco; ogni colonna è già definita per nome in `COLUMNS`, quindi una colonna nuova è una voce lì e la scelta cambia solo il corpo della funzione. Da decidere: la scelta è di ogni persona o dell'admin per tutti |
| **Le etichette colorate: ciò che resta** (i menù ancora di sistema e qualche prova nel browser) | un menù di sistema non mostra colori | [etichette.md](etichette.md), «Da finire» |
| **L'import del foglio nuovo della tesoreria** (quello con la colonna Forma) | «Import from Excel» legge solo il foglio con un gruppo di colonne per conto | `cashSheet.ts`; prima va scelto quale vista tenere ([da-decidere.md](da-decidere.md), D15) |
| **REGISTRY interfaccia di tutto il database** (deciso il 1° dicembre 2026; Movements, Budget lines e Items si vedono): le altre tabelle, le colonne aggiunte, i collegamenti | ogni cambio di struttura della tesoreria oggi chiede codice | [registry-tabelle-fisse.md](registry-tabelle-fisse.md), §1bis e §8 |
| **DESIGN.md** (`/impeccable document`) | scrivere il sistema di design adesso che è stabile | [stile-interfaccia.md](stile-interfaccia.md), [PRODUCT.md](../PRODUCT.md) |

Fatte il 13 dicembre 2026 e tolte da qui: le prove automatiche nel browser (29, in Chrome, Firefox, Safari e un telefono, con l'accessibilità: [collaudo.md](collaudo.md)).
