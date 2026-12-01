# Da fare

Le cose decise o chieste ma non ancora fatte, in un posto solo. Le **decisioni** ancora da prendere stanno in [da-decidere.md](da-decidere.md); ciò che è scritto nel codice in attesa di diventare un'impostazione sta in [hardcoded-registry.md](hardcoded-registry.md). Quando una cosa è fatta si toglie da qui.

| Cosa | Perché | Da dove si parte |
| --- | --- | --- |
| **La vista compatta del budget configurabile** (chiesta il 30 novembre 2026): scegliere quali colonne mostra e in che ordine | oggi sono fisse per tutti (ITEM, BRAND, MODEL, QTY e OUTFLOW di EXPECTED e di ACTUAL, STATE) | `compactColumnIds()` in `apps/web/src/modules/budget/compactColumns.tsx`: restituisce l'elenco; ogni colonna è già definita per nome in `COLUMNS`, quindi una colonna nuova è una voce lì e la scelta cambia solo il corpo della funzione. Da decidere: la scelta è di ogni persona o dell'admin per tutti |
| **Gli anni del registro di cassa e la vista settembre–agosto** (chiesti il 1° dicembre 2026; piano approvato) | oggi un anno vuoto non si può aprire, e registro e rendiconto sono solo per anno solare | [istruzioni-registro-anni.md](istruzioni-registro-anni.md) |
| **Le etichette colorate: ciò che resta** (giro nel browser e documenti) | il codice c'è e le prove passano, ma non è finito | [etichette.md](etichette.md), «Da finire» |
| **Prove automatiche nel browser** | la lacuna più grande del collaudo, e l'interfaccia è cambiata molto | [collaudo.md](collaudo.md), §3 |
| **DESIGN.md** (`/impeccable document`) | scrivere il sistema di design adesso che è stabile | [stile-interfaccia.md](stile-interfaccia.md), [PRODUCT.md](../PRODUCT.md) |
