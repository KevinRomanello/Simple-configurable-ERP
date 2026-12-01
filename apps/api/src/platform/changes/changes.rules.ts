import { contracts } from "../../core/contracts";
import { forbidden } from "../../core/errors";
import { canKeepCategories, requireAdmin } from "../auth/auth.service";
import { undoRules } from "../platform.public";

// How Ctrl+Z puts back the core's own tables (docs/accesso-e-storico.md, §8.5): the same people who change them today. The categories
// are kept by the admins and the users, everything else of the core by the admins; the keys of the services never come back.

contracts.declare(undoRules, "platform", {
  tables: ["category", "vat_rate", "setting", "season", "app_user", "user_area", "user_flag", "app_module", "label"],
  never: ["api_token"],
  check: async (_tx, rows, user) => {
    if (rows.some((r) => r.table !== "category")) requireAdmin(user);
    else if (!(await canKeepCategories(user))) throw forbidden("Only an admin or a user can change this list");
  },
});
