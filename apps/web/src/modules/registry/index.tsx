import { faAddressBook, faTableList } from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import { lazyPage } from "../../core/lazyPage";
import { MenuLink, type Manifest } from "../../platform/manifest";
import type { Me } from "../../platform/types";
import { registry } from "./api";
import { HomeForms } from "./HomeForms";

const FormPage = lazyPage(() => import("./FormPage"), "FormPage");
const RegistryHome = lazyPage(() => import("./RegistryHome"), "RegistryHome");
const RegistrySettings = lazyPage(() => import("./RegistrySettings"), "RegistrySettings");
const TablePage = lazyPage(() => import("./TablePage"), "TablePage");

const useTables = () => useQuery({ queryKey: ["registry-tables"], queryFn: registry.tables });
const useMyForms = () => useQuery({ queryKey: ["registry-forms"], queryFn: registry.myForms });

/** The group of the registry: an admin always sees it, the others when they have a table to look at or a form to fill in. */
function useRegistryShown(me: Me) {
  const tables = useTables();
  const forms = useMyForms();
  return me.role === "admin" || (tables.data?.length ?? 0) > 0 || (forms.data?.length ?? 0) > 0;
}

/** The registries of the team (docs/anagrafiche.md); the forms the person may fill in and the tables of the site are in REGISTRY (the forms on HOME too). */
function RegistryLinks() {
  const tables = useTables();
  const own = tables.data?.filter((t) => !t.fixed);
  return (
    <>
      <MenuLink to="/registry" icon={faAddressBook} end>REGISTRY</MenuLink>
      {own?.map((t) => (
        <MenuLink key={t.id} to={`/registry/${t.id}`} icon={faTableList}>{`${t.icon ? `${t.icon} ` : ""}${t.name}`}</MenuLink>
      ))}
    </>
  );
}

/** The registry (docs/anagrafiche.md, docs/moduli-architettura.md §7.2): its tables, its public forms, and its section of Settings. */
export const registryManifest: Manifest = {
  key: "registry",
  routes: [
    { path: "registry", element: <RegistryHome /> },
    { path: "registry/:table", element: <TablePage /> },
  ],
  // a form of the registry stands alone, and opens without signing in when it is public
  openRoutes: [{ path: "forms/:slug", element: <FormPage /> }],
  menuGroups: [{ id: "registry", title: "Registry", order: 70, paths: ["/registry"], useShown: useRegistryShown }],
  menu: [{ group: "registry", order: 10, element: <RegistryLinks /> }],
  // the people of the registry, the roles of the ERP taken from it and the keys of the services: admins
  settings: [{ key: "registry", label: "Registry", order: 40, allowed: (me) => me.permissions.canManageSettings, Content: RegistrySettings }],
  home: [{ key: "forms", place: "section", order: 40, element: <HomeForms /> }],
};
