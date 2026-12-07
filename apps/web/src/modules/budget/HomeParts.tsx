import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { budgetApi } from "./api";
import { platformApi } from "../../platform/api";
import { useMe } from "../../platform/auth";
import { HomeTodo } from "../../platform/home";
import { useSeason } from "../../platform/season";
import { date, money, moneyShort } from "../../core/format";
import { Loading, Panel } from "../../core/ui";
import type { Upcoming } from "../../core/calcTypes";

/** The areas HOME is about: a user's own, and every area for whoever keeps none, or is not a user. */
function useHomeAreas() {
  const me = useMe();
  const areas = useQuery({ queryKey: ["areas"], queryFn: platformApi.areas });
  const mine = me.role === "pm" ? (areas.data?.filter((area) => me.areaIds.includes(area.id)).map((area) => area.code) ?? []) : [];
  return { areas: areas.data, own: mine.length > 0, includes: (code: string) => mine.length === 0 || mine.includes(code) };
}

/** What each area has spent of what it expects to, as bars: orange when it went over. */
export function HomeAreas() {
  const season = useSeason();
  const { areas, own, includes } = useHomeAreas();
  const totals = useQuery({ queryKey: ["totals", "season", String(season?.id ?? "")], queryFn: () => budgetApi.totals(season!.id), enabled: season !== undefined });
  const rows = areas && totals.data?.blocks.find((b) => b.block === "ALL")?.rows.filter((r) => includes(r.areaCode));
  // the derived area (what is outside the budget) has no page and no estimate to go over
  const pages = new Set(areas?.filter((area) => !area.derived).map((area) => area.code));
  const longest = Math.max(1, ...(rows ?? []).flatMap((r) => [r.estimateOutflowCents, r.actualOutflowCents]));
  const bar = (cents: number) => ({ width: `${(Math.max(0, cents) / longest) * 100}%` });
  return (
    <Panel title={own ? "Your areas" : "Budget by area"} actions={<Link to="/total/season" className="item-link">TOTAL</Link>}>
      {!rows ? (
        <Loading />
      ) : rows.length === 0 ? (
        <p className="muted">Nothing in the budget yet.</p>
      ) : (
        <>
          <ul className="area-bars">
            {rows.map((r) => (
              <li key={r.areaCode}>
                {pages.has(r.areaCode) ? <Link to={`/budget/${r.areaCode}`} className="bold">{r.areaName}</Link> : <span className="bold">{r.areaName}</span>}
                <span className="bars" aria-hidden="true">
                  <i className="expected" style={bar(r.estimateOutflowCents)} />
                  <i className="spent" style={bar(r.actualOutflowCents)} />
                </span>
                <span className={`figures${pages.has(r.areaCode) && r.actualOutflowCents > r.estimateOutflowCents ? " over" : ""}`}>
                  <span className="sr-only">spent </span>{moneyShort(r.actualOutflowCents / 100)}
                  <span className="muted"> <span aria-hidden="true">/</span><span className="sr-only">expected</span> {moneyShort(r.estimateOutflowCents / 100)}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="bars-legend muted" aria-hidden="true"><i className="spent" /> spent <i className="expected" /> expected</p>
        </>
      )}
    </Panel>
  );
}

// the VAT says what it is in its name
const KINDS: Record<Upcoming["kind"], string> = { purchase: " · Purchase", inflow: " · Expected inflow", vat: "" };

/** The page where each kind of coming money is looked after. VAT goes to the GANTT: TO PAY has not the one on sponsorship. */
const pageOf = (u: Upcoming) => (u.kind === "purchase" ? `/budget/${u.areaCode}?line=${u.lineId}` : u.kind === "inflow" ? "/cash-flow" : "/gantt/actual");

/** The next money to move: purchases, expected inflows and VAT, the nearest first (the server leaves out what the role does not see). */
export function HomeUpcoming() {
  const { areas, includes } = useHomeAreas();
  const upcoming = useQuery({ queryKey: ["upcoming"], queryFn: budgetApi.upcoming });
  const next = areas && upcoming.data?.filter((u) => u.areaCode === null || includes(u.areaCode)).slice(0, 6);
  return (
    <Panel title="Coming up" actions={<Link to="/gantt" className="item-link">GANTT</Link>}>
      {!next ? (
        <Loading />
      ) : next.length === 0 ? (
        <p className="muted">Nothing is planned from today on.</p>
      ) : (
        <ul className="home-rows">
          {next.map((u) => (
            <li key={`${u.kind}-${u.date}-${u.lineId ?? u.label}`}>
              <Link to={pageOf(u)}>{u.kind === "vat" ? "VAT to pay" : u.label}</Link>
              <span className="meta muted">{date(u.date)}{KINDS[u.kind]}</span>
              <span className={u.cents > 0 ? "value coming-in" : "value"}>{u.cents > 0 ? "+" : ""}{money(u.cents)}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** The money that was expected by now and has not come. */
export function LateInflows() {
  const inflows = useQuery({ queryKey: ["inflows", "estimate"], queryFn: () => budgetApi.inflows("estimate") });
  const late = inflows.data?.filter((i) => i.late) ?? [];
  return <HomeTodo warn count={late.length} label={late.length === 1 ? "expected inflow is late" : "expected inflows are late"} detail={late.slice(0, 3).map((i) => i.sourceName).join(", ")} to="/cash-flow" />;
}
