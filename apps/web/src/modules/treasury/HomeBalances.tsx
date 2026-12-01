import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { totalLabel } from "./accounts";
import { treasuryApi } from "./api";
import { Cards, MoneyCard, Panel } from "../../core/ui";

/** What the team has today, from the register: one card per open account, and the total. */
export function HomeBalances() {
  const register = useQuery({ queryKey: ["cash-register", "now"], queryFn: () => treasuryApi.cashRegister() });
  if (!register.data) return null;
  const { accounts, closing, total } = register.data;
  return (
    <Panel title="The team's money" actions={<Link to="/register" className="item-link">CASH REGISTER</Link>}>
      <Cards>
        {accounts.filter((a) => !a.closed).map((a) => <MoneyCard key={a.key} caption={a.name} cents={closing[a.key] ?? 0} />)}
        <MoneyCard caption={totalLabel(accounts)} cents={total.closing} />
      </Cards>
    </Panel>
  );
}
