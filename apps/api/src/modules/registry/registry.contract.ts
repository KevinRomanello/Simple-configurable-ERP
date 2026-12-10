import { contracts } from "../../core/contracts";
import { regTable } from "../../db/schema/registry";
import { labelIds, labelKinds, moduleInfo, undoRules } from "../../platform/platform.public";
import { registryUndo } from "./registry.undo";

// How the registry presents itself to the core (docs/moduli-architettura.md, §8): its switch in Settings › App › Modules and its addresses,
// /api/registry/… (the public forms and the services' too). It is read when the server starts (wiring.ts).

contracts.declare(moduleInfo, "registry", {
  key: "registry",
  order: 40,
  label: "Registry",
  description: "The registries of the team (the people, the sponsors…), the forms that fill them in, and the keys and webhooks for n8n.",
});

// the colour of each table: the links to its records are labels of that colour (an admin changes it in the settings of the table)
contracts.declare(labelKinds, "registry", { kind: "registry-table", title: "Registry tables", refs: async (db) => labelIds(await db.select({ id: regTable.id }).from(regTable)) });

// how Ctrl+Z puts back the rows of the registry (docs/accesso-e-storico.md, §8.5)
contracts.declare(undoRules, "registry", registryUndo);
