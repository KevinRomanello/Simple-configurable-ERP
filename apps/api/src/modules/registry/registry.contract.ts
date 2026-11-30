import { contracts } from "../../core/contracts";
import { moduleInfo, undoRules } from "../../platform/platform.public";
import { registryUndo } from "./registry.undo";

// How the registry presents itself to the core (docs/moduli-architettura.md, §8): its switch in Settings › App › Modules and its addresses,
// /api/registry/… (the public forms and the services' too). It is read when the server starts (wiring.ts).

contracts.declare(moduleInfo, "registry", {
  key: "registry",
  order: 40,
  label: "Registry",
  description: "The registries of the team (the people, the sponsors…), the forms that fill them in, and the keys and webhooks for n8n.",
});

// how Ctrl+Z puts back the rows of the registry (docs/accesso-e-storico.md, §8.5)
contracts.declare(undoRules, "registry", registryUndo);
