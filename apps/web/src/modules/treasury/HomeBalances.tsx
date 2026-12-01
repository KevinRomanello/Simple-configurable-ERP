import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { useAccounts } from "./accounts";
import { treasuryApi } from "./api";
import { Cards, MoneyCard, Panel } from "../../core/ui";

/** What the team has today, from the register. */
export function HomeBalances() {
  const accounts = useAccounts();
  const register = useQuery({ queryKey: ["cash-register", "now"], queryFn: () => treasuryApi.cashRegister() });
  if (!register.data) return null;
  const { closing, total } = register.data;
  return (
    <Panel title="The team's money" actions={<Link to="/register" className="item-link">CASH REGISTER</Link>}>
      <Cards>
        {accounts.map((a) => <MoneyCard key={a.value} caption={a.label} cents={closing[a.value]} />)}
        <MoneyCard caption="Totale (cassa + banca)" cents={total.closing} />
      </Cards>
    </Panel>
  );
}
