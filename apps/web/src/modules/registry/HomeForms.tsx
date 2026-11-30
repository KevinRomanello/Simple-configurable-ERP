import { useQuery } from "@tanstack/react-query";
import { registry } from "./api";
import { Panel } from "../../core/ui";

/** The forms the person may fill in (they are in REGISTRY too). */
export function HomeForms() {
  const forms = useQuery({ queryKey: ["registry-forms"], queryFn: registry.myForms });
  if (!forms.data?.length) return null;
  return (
    <Panel title="Forms to fill in">
      <ul className="link-list">
        {forms.data.map((f) => (
          <li key={f.id}><a href={`/forms/${f.slug}`}>{f.name}</a></li>
        ))}
      </ul>
    </Panel>
  );
}
