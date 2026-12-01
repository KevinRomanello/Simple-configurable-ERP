-- The register's lists get the colours of the sheet of the treasury (docs/etichette.md): for the Voci a colour for each section, pale for
-- the money in and strong for the costs. Only what has no colour of its own: one an admin chose stays.
INSERT INTO "label" ("kind", "key", "color")
SELECT 'voce', c.id::text, d.color
FROM (VALUES
  ('1. QUOTE ASSOCIATIVE', 'violet'),
  ('2.1 da soci e tesserati', 'teal'),
  ('2.2 da altre associazioni', 'teal'),
  ('2.3 da altri (ad es. Federazioni)', 'teal'),
  ('3.1 da soci', 'blue'),
  ('3.2 da non soci', 'blue'),
  ('4.1 da comune, provincia, regione, stato', 'green'),
  ('4.2 da Comunità Europea e da altri organismi internazionali', 'green'),
  ('4.3 da 5 per mille', 'green'),
  ('4.4 da università', 'green'),
  ('5. ENTRATE DA ATTIVITA’ COMMERCIALI', 'amber'),
  ('6.1 Da pubblicità e sponsorizzazioni', 'amber'),
  ('6.2 per attività svolte nei confronti di non associati', 'amber'),
  ('6.3 Entrate commerciali di altro tipo (rimborsi)', 'amber'),
  ('7.1 Da rendite patrimoniali', 'orange'),
  ('7.2 rendite finanziarie', 'orange'),
  ('7.3 altro: CAMBI ATTIVI', 'orange'),
  ('1.1 Attrezzature', 'deep-violet'),
  ('1.2 Cancelleria e materiali da ufficio', 'deep-violet'),
  ('1.3 Materiale sportivo (per le ASD)', 'deep-violet'),
  ('1.4 Altro', 'deep-violet'),
  ('2.1 Assicurazioni', 'deep-teal'),
  ('2.2 Servizi informatici', 'deep-teal'),
  ('2.3 Spese postali', 'deep-teal'),
  ('2.4 Consulenze/ servizi contabili', 'deep-teal'),
  ('2.5 Altri', 'deep-teal'),
  ('3.1 Luce', 'deep-blue'),
  ('3.2 Acqua', 'deep-blue'),
  ('3.3 Gas', 'deep-blue'),
  ('3.4 Altre', 'deep-blue'),
  ('4.1 Affitti', 'deep-green'),
  ('4.2 Noleggi', 'deep-green'),
  ('4.3 Altri', 'deep-green'),
  ('5.1 Affiliazioni a federazioni', 'deep-amber'),
  ('5.2 Altri', 'deep-amber'),
  ('6.1 Costi per collaboratori (occasionali, forfettari e dipendenti)', 'deep-orange'),
  ('6.2 Rimborsi spese analitici', 'deep-orange'),
  ('6.3 Altri costi', 'deep-orange'),
  ('7.1 Commissioni e spese tenuta conto', 'deep-red'),
  ('7.2 Altri', 'deep-red'),
  ('8.1 IRES/IRAP', 'deep-grey'),
  ('8.2 Imposta di bollo', 'deep-grey'),
  ('8.3 Dazi doganali', 'deep-grey'),
  ('9.1 IVA a credito', 'grey'),
  ('9.2 IVA a debito', 'grey'),
  ('9.3 Liquidazione IVA', 'grey'),
  ('9.4 Pec aruba', 'grey'),
  ('9.5 saldo fattura', 'grey')
) AS d(name, color)
JOIN "cash_category" c ON lower(trim(c.name)) = lower(d.name)
ON CONFLICT ("kind", "key") DO NOTHING;--> statement-breakpoint
INSERT INTO "label" ("kind", "key", "color")
SELECT 'cash-method', m.id::text, d.color
FROM (VALUES
  ('Completato bonifico', 'deep-green'),
  ('Completato visa', 'deep-blue'),
  ('Cassa', 'green'),
  ('Paypal', 'blue'),
  ('Automatico', 'red')
) AS d(name, color)
JOIN "cash_method" m ON lower(trim(m.name)) = lower(d.name)
ON CONFLICT ("kind", "key") DO NOTHING;--> statement-breakpoint
-- the accounts had the colours of migration 0048; one that was changed since then stays
UPDATE "label" l SET "color" = d.color
FROM (VALUES
  ('cash', 'green', 'orange'),
  ('bank', 'blue', 'amber'),
  ('paypal', 'violet', 'blue')
) AS d(key, started, color)
JOIN "cash_account" a ON a.key = d.key
WHERE l.kind = 'account' AND l.key = a.id::text AND l.color = d.started;
