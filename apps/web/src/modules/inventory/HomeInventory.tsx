import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "../../core/Button";
import { Panel } from "../../core/ui";

/** The search of the inventory, from the first page: what is in the workshop and where. */
export function HomeInventory() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const find = () => navigate(text.trim() ? `/inventory?search=${encodeURIComponent(text.trim())}` : "/inventory");
  return (
    <Panel title="Find in the inventory">
      <div className="search-line" role="search">
        <input className="input" aria-label="Search the inventory" placeholder="Name, code, what it is for…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && find()} />
        <Button variant="ghost" icon={faMagnifyingGlass} onClick={find}>Find</Button>
      </div>
    </Panel>
  );
}
