import { faLock } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { registry } from "./api";
import { DraftNote } from "../../core/DraftNote";
import { Field, FormPanel, Loading, PageHeader, Panel } from "../../core/ui";
import { useMe } from "../../platform/auth";
import { sheetAsCsv } from "./registrySheet";
import { useTableColor } from "./Values";
import { useAction } from "../../core/useAction";
import { fieldSetter, useDraft } from "../../core/useDraft";

/** REGISTRY: the tables the person may see, by section, and the forms they may fill in (docs/anagrafiche.md). */
export function RegistryHome() {
  const isAdmin = useMe().role === "admin";
  const tables = useQuery({ queryKey: ["registry-tables"], queryFn: registry.tables });
  const forms = useQuery({ queryKey: ["registry-forms"], queryFn: registry.myForms });
  const colorOf = useTableColor();
  if (!tables.data) return <Loading />;
  // the tables of the team first, then the ones of the site, each under its part
  const own = tables.data.filter((t) => !t.fixed);
  const parts = [own, tables.data.filter((t) => t.fixed)].flatMap((list) => [...new Set(list.map((t) => t.section))].map((section) => ({ section, list: list.filter((t) => t.section === section), fixed: list !== own })));
  return (
    <>
      <PageHeader
        title="REGISTRY"
        description="The registries of the team: people, areas, projects, certificates, anything. Fields, views and forms are chosen here, like in NocoDB; who sees what is chosen per table. The tables with a lock are the ones of the site (the movements, the lines of the budget…): here they are looked at, filtered and added up, with the same numbers as their pages, and changed there."
        add={isAdmin ? { label: "New table", draftKey: "registry:new-table", form: (close) => <NewTable onDone={close} /> } : undefined}
      />
      {tables.data.length === 0 && <p className="empty">{isAdmin ? "No tables yet: add the first one." : "There is nothing for you here yet."}</p>}
      {parts.map(({ section, list, fixed }) => (
        <Panel key={`${fixed} ${section}`} title={section || "Tables"}>
          {/* one row per table, the whole row a link; the dot is the colour of the links to its records */}
          <ul className="table-index">
            {list.map((t) => (
              <li key={t.id}>
                <Link to={`/registry/${t.id}`}>
                  <span className="table-dot" style={{ background: `var(--label-${colorOf(t.id) ?? "grey"}-text)` }} aria-hidden />
                  <span className="table-name">{t.icon} {t.name}</span>
                  {fixed && <FontAwesomeIcon icon={faLock} className="faint" title="A table of the site: its records are changed in its page" />}
                  <span className="muted">{t.description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ))}
      {(forms.data?.length ?? 0) > 0 && (
        <Panel title="Forms">
          <ul className="link-list">
            {forms.data!.map((f) => (
              <li key={f.id}>
                <a href={`/forms/${f.slug}`}>{f.name}</a> <span className="muted">· {f.table}{f.access === "public" ? " · public" : ""}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function NewTable({ onDone }: { onDone: () => void }) {
  const act = useAction();
  const navigate = useNavigate();
  const [form, setForm, saved] = useDraft("registry:new-table", { name: "", section: "" });
  const { name, section } = form;
  const set = fieldSetter(setForm);
  // a file is not kept: it has to be chosen again
  const [file, setFile] = useState<File | null>(null);
  // from a file: one field per column, with the type its values fit (NocoDB's "Create table from CSV / Excel")
  const make = async () => {
    if (!file) return registry.createTable({ name: name.trim(), section: section.trim() });
    const csv = file.name.toLowerCase().endsWith(".xlsx") ? await sheetAsCsv(file) : await file.text();
    return registry.tableFromCsv({ name: name.trim(), section: section.trim(), csv });
  };
  const add = async () => {
    let id = 0;
    if (await act(async () => (id = (await make()).id))) {
      saved.discard();
      onDone();
      void navigate(`/registry/${id}`);
    }
  };
  return (
    <FormPanel title="New table" description="It starts with a Name field and a view of all its records; or with the columns and rows of a file." submitLabel="Add table" canSubmit={name.trim() !== ""} onSubmit={add} onCancel={() => saved.leave(onDone)}>
      <DraftNote draft={saved} />
      <Field label="Name" htmlFor="table-new-name"><input id="table-new-name" className="input small" value={name} autoFocus onChange={(e) => set("name")(e.target.value)} /></Field>
      <Field label="Section" htmlFor="table-new-section"><input id="table-new-section" className="input small" placeholder="HR & Recruitment" value={section} onChange={(e) => set("section")(e.target.value)} /></Field>
      <Field label="From a file (optional)" htmlFor="table-new-file">
        <input id="table-new-file" type="file" accept=".csv,text/csv,.xlsx" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !name) set("name")(f.name.replace(/\.(csv|xlsx)$/i, "")); }} />
      </Field>
    </FormPanel>
  );
}
