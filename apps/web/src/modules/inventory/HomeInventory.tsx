import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { inventoryApi } from "./api";
import { MOVEMENT_KINDS, movementQuantity } from "./inventory";
import { readPrice } from "./price";
import { Button } from "../../core/Button";
import { date, money } from "../../core/format";
import { Loading, Panel } from "../../core/ui";

/** The price the inventory pages start from: the figures of HOME are the ones read there. */
const PRICE = readPrice(new URLSearchParams());

const total = <T,>(rows: T[], of: (row: T) => number | null) => rows.reduce((sum, row) => sum + (of(row) ?? 0), 0);

/** What the shelf holds and is worth, what the season bought and used, and the search. */
export function HomeShelf() {
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const find = () => navigate(text.trim() ? `/inventory?search=${encodeURIComponent(text.trim())}` : "/inventory");
  const items = useQuery({ queryKey: ["inventory-items", PRICE, {}], queryFn: () => inventoryApi.inventoryItems(PRICE) });
  const stats = useQuery({ queryKey: ["inventory-stats", "category", PRICE.basis], queryFn: () => inventoryApi.inventoryStats("category", PRICE.basis) });
  const onShelf = items.data?.filter((i) => i.onHandMilli > 0).length;
  return (
    <Panel title="On the shelf" actions={<Link to="/inventory/stats" className="item-link">INVENTORY STATS</Link>}>
      {!items.data || !stats.data ? (
        <Loading />
      ) : (
        <>
          <p className="home-big">
            <strong>{money(total(items.data, (i) => i.valueCents))}</strong>
            <span className="muted">{onShelf} {onShelf === 1 ? "item" : "items"}</span>
          </p>
          <dl className="home-pairs">
            <div><dt className="muted">Bought this season</dt><dd>{money(total(stats.data.rows, (r) => r.boughtCents))}</dd></div>
            <div><dt className="muted">Used this season</dt><dd>{money(total(stats.data.rows, (r) => r.usedCents))}</dd></div>
          </dl>
        </>
      )}
      <div className="search-line" role="search">
        <input className="input" aria-label="Search the inventory" placeholder="Name or code…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && find()} />
        <Button variant="ghost" icon={faMagnifyingGlass} onClick={find}>Find</Button>
      </div>
    </Panel>
  );
}

/** The last things that arrived, were used, moved or counted. */
export function HomeMovements() {
  const latest = useQuery({ queryKey: ["inventory-latest"], queryFn: inventoryApi.latestMovements });
  return (
    <Panel title="Latest movements" actions={<Link to="/inventory" className="item-link">INVENTORY</Link>}>
      {!latest.data ? (
        <Loading />
      ) : latest.data.length === 0 ? (
        <p className="muted">Nothing has moved yet.</p>
      ) : (
        <ul className="home-rows">
          {latest.data.map((m) => (
            <li key={m.id}>
              <Link to={`/inventory/items/${m.itemId}`}>{m.item}</Link>
              <span className="meta muted">{MOVEMENT_KINDS[m.kind]} · {date(m.on)}</span>
              <span className="value">{movementQuantity(m, m.unit)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
