import { contracts } from "../../core/contracts";
import { bridgeInfo, undoRules } from "../../platform/platform.public";

// How the bridge between the registry and the access to the ERP presents itself to the core (docs/moduli-architettura.md, §8): it answers
// under /api/registry-access/… and is on only while the registry is. It is read when the server starts (wiring.ts).

contracts.declare(bridgeInfo, "registry-access", {
  key: "registry-access",
  needs: ["registry"],
  hides: "the roles of the ERP taken from the registry",
});

// Ctrl+Z never puts back the link between the registry and the roles (docs/accesso-e-storico.md, §8.5): it changes the accounts, it is the system's
contracts.declare(undoRules, "registry-access", { tables: [], never: ["role_sync"], check: async () => undefined });
