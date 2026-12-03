import { faArrowUpRightFromSquare } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { showValue } from "./params";
import type { TypeParam } from "./types";

/** What is written in a parameter, as the pages show it: a link is a button that opens it in a new tab, named by its site. */
export function ParamValue({ param, value }: { param: TypeParam; value: string | boolean | undefined }) {
  if (param.kind !== "link" || typeof value !== "string") return <>{showValue(param, value)}</>;
  const site = /^https?:\/\/([^/]+)/i.exec(value)?.[1] ?? value;
  return (
    <a className="btn ghost small" href={value} target="_blank" rel="noopener noreferrer" title={value}>
      <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
      {site}
    </a>
  );
}
