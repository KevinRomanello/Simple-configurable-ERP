import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { today } from "../../core/today";
import { resetData, testApp } from "../../../test/helpers";

// The register tied to the rest: an expected inflow that arrived, a payment that paid budget lines
// (docs/registro-di-cassa.md, section 5bis).

const api = testApp();
afterAll(() => api.close());
beforeEach(resetData);

const TREASURER = { email: "treasury@team.test", role: "pm" as const, treasury: true };
const PM = { email: "pm@team.test", role: "pm" as const, areas: ["mt-dmt"] };
const SP = { email: "sp@team.test", role: "pm" as const, sponsors: true };

const later = (days: number) => new Date(new Date(`${today()}T12:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
const year = Number(today().slice(0, 4));

/** The register starts with 1000 in the bank today, so the BANK is the register's. */
const openRegister = () => api.put("/api/treasury/openings", { year, account: "bank", amount: "1000" });
const entry = async (body: object) => {
  const created = await api.post("/api/treasury/entries", { on: today(), description: "x", account: "bank", direction: "in", amount: "10", ...body });
  expect(created.status).toBe(201);
  return created.body;
};
const inflow = async (body: object = {}) =>
  (await api.post("/api/budget/inflows", { phase: "estimate", sourceName: "Acme", amount: "500", inflowDate: later(-5), sponsorship: true, ...body })).body;
const inflows = async (phase = "estimate") => (await api.get(`/api/budget/inflows?phase=${phase}`)).body;
const cashFlow = async () => (await api.get("/api/budget/views/cashflow")).body;
const register = async () => (await api.get(`/api/treasury/register?year=${year}`)).body;

describe("an expected inflow that arrives", () => {
  it("is late while it has not, counted from the day after the BANK; received, it counts with the day and the amount of its movement", async () => {
    await openRegister();
    const gala = await inflow({ amount: "500", sponsorship: false });
    expect((await inflows())[0]).toMatchObject({ late: true, cashEntryId: null, receivedOn: null });
    expect((await cashFlow()).estimate.summary.totalCashFlowCents).toBe(100_000 + 50_000);

    // it came in two days ago, and 20 less than expected
    const received = await api.post(`/api/treasury-budget/inflows/${gala.id}/receive`, { on: later(-2), account: "bank", amount: "480" });
    expect(received.status).toBe(204);
    expect((await inflows())[0]).toMatchObject({ late: false, receivedOn: later(-2), receivedAmount: "480.00", amount: "500.00" });
    // the movement is in the register and in the BANK: it is not counted a second time
    expect((await cashFlow()).bank.amountCents).toBe(100_000 + 48_000);
    expect((await cashFlow()).estimate.summary.totalCashFlowCents).toBe(100_000 + 48_000);
    const row = (await register()).entries.find((e: { description: string }) => e.description === "Acme");
    expect(row).toMatchObject({ cents: 48_000, sponsorship: false, inflow: { id: gala.id, sourceName: "Acme" } });
  });

  it("keeps owing the VAT of a sponsorship that has already reached the BANK", async () => {
    await openRegister();
    const gala = await inflow({ sponsorship: true });
    const before = (await cashFlow()).estimate.summary;
    await api.post(`/api/treasury-budget/inflows/${gala.id}/receive`, { on: later(-2), account: "bank" });
    const after = (await cashFlow()).estimate.summary;
    // 11% of 500, due on the first day of the next quarter, which is after the BANK day
    expect(after.teamOutflowsCents).toBe(5_500);
    expect(after.totalCashFlowCents).toBe(before.totalCashFlowCents); // 1000 + 500 either way
  });

  it("can be tied to a movement that is already in the register, once, and only to money in", async () => {
    await openRegister();
    const a = await inflow({ sourceName: "A" });
    const b = await inflow({ sourceName: "B" });
    const wire = await entry({ on: later(-1), description: "Wire from A", amount: "500", sponsorship: true });
    const paid = await entry({ direction: "out", amount: "20" });

    expect((await api.get("/api/treasury-budget/inflows/receivable")).body.map((e: { id: number }) => e.id)).toContain(wire.id);
    expect((await api.post(`/api/treasury-budget/inflows/${a.id}/receive`, { entryId: wire.id })).status).toBe(204);
    expect((await api.get("/api/treasury-budget/inflows/receivable")).body.map((e: { id: number }) => e.id)).not.toContain(wire.id);
    expect((await api.post(`/api/treasury-budget/inflows/${b.id}/receive`, { entryId: wire.id })).status).toBe(409);
    expect((await api.post(`/api/treasury-budget/inflows/${b.id}/receive`, { entryId: paid.id })).status).toBe(400);
    expect((await api.post(`/api/treasury-budget/inflows/${b.id}/receive`, { entryId: 99_999 })).status).toBe(404);
    expect((await api.post(`/api/treasury-budget/inflows/${a.id}/receive`, { on: today(), account: "cash" })).status).toBe(409); // already received
  });

  it("goes back to expected with Not received, and when its movement is deleted; the movement does not turn into a payment", async () => {
    await openRegister();
    const a = await inflow({ sourceName: "A" });
    const b = await inflow({ sourceName: "B" });
    const wire = await entry({ on: later(-1), amount: "500" });
    await api.post(`/api/treasury-budget/inflows/${a.id}/receive`, { entryId: wire.id });
    expect((await api.patch(`/api/treasury/entries/${wire.id}`, { direction: "out" })).status).toBe(409);

    expect((await api.del(`/api/treasury-budget/inflows/${a.id}/receive`)).status).toBe(204);
    expect((await inflows()).find((i: { id: number }) => i.id === a.id)).toMatchObject({ cashEntryId: null, late: true });
    expect((await register()).entries.some((e: { id: number }) => e.id === wire.id)).toBe(true); // the movement stays

    await api.post(`/api/treasury-budget/inflows/${b.id}/receive`, { on: later(-1), account: "cash" });
    const made = (await register()).entries.find((e: { inflow: unknown }) => e.inflow);
    expect((await api.del(`/api/treasury/entries/${made.id}`)).status).toBe(204);
    expect((await inflows()).find((i: { id: number }) => i.id === b.id)).toMatchObject({ cashEntryId: null, late: true });
  });

  it("is received by the treasury and the admins only, and only on the expected side", async () => {
    await openRegister();
    const gala = await inflow();
    for (const person of [PM, SP]) {
      expect((await api.as(person).post(`/api/treasury-budget/inflows/${gala.id}/receive`, { on: today(), account: "bank" })).status).toBe(403);
      expect((await api.as(person).get("/api/treasury-budget/inflows/receivable")).status).toBe(403);
    }
    expect((await api.as(TREASURER).post(`/api/treasury-budget/inflows/${gala.id}/receive`, { on: today(), account: "bank" })).status).toBe(204);
    // the sponsors box adds and deletes inflows but cannot take apart what the treasury received: not undo it, not delete it
    expect((await api.as(SP).del(`/api/treasury-budget/inflows/${gala.id}/receive`)).status).toBe(403);
    expect((await api.as(SP).del(`/api/budget/inflows/${gala.id}`)).status).toBe(403);

    // the money that arrived with the sponsorship box is also an actual inflow now, read from the register
    expect((await api.get("/api/budget/inflows?phase=actual")).body).toMatchObject([{ sourceName: "Acme", source: "register" }]);
    expect((await api.post("/api/treasury-budget/inflows/99999/receive", { on: today(), account: "bank" })).status).toBe(404);
    expect((await api.post(`/api/treasury-budget/inflows/${gala.id}/receive`, { on: "nope", account: "bank" })).status).toBe(400);
    expect((await api.post(`/api/treasury-budget/inflows/${gala.id}/receive`, {})).status).toBe(400);
  });

  it("keeps its tie while a module is off: only the treasury deletes it, and its movement stays money in", async () => {
    await openRegister();
    const gala = await inflow();
    expect((await api.as(TREASURER).post(`/api/treasury-budget/inflows/${gala.id}/receive`, { on: today(), account: "bank" })).status).toBe(204);
    const wire = (await register()).entries.find((e: { inflow: unknown }) => e.inflow);

    // the treasury off: the sponsors box still adds and deletes inflows, but not one the treasury received
    expect((await api.patch("/api/modules/treasury", { enabled: false })).status).toBe(204);
    expect((await api.as(SP).del(`/api/budget/inflows/${gala.id}`)).status).toBe(403);

    // the budget off instead: the movement that received the inflow still does not turn into a payment
    expect((await api.patch("/api/modules/treasury", { enabled: true })).status).toBe(204);
    expect((await api.patch("/api/modules/budget", { enabled: false })).status).toBe(204);
    expect((await api.patch(`/api/treasury/entries/${wire.id}`, { direction: "out" })).status).toBe(409);
  });

  it("is not a thing when the BANK is written by hand: the expected inflows count as they always did", async () => {
    await api.put("/api/budget/bank", { amount: "100", asOfDate: later(-10) });
    await inflow({ amount: "500", inflowDate: later(-5) });
    expect((await inflows())[0]).toMatchObject({ late: false });
    expect((await cashFlow()).estimate.summary.totalCashFlowCents).toBe(10_000 + 50_000);
  });
});

describe("the actual side with the BANK from the register", () => {
  it("is the sponsorship money of the register in the season, read only; typed actual inflows are not used", async () => {
    await api.post("/api/budget/inflows", { phase: "actual", sourceName: "Typed before", amount: "70" });
    await openRegister();
    await entry({ description: "Sponsor wire", amount: "300", sponsorship: true });
    await entry({ description: "Membership fee", amount: "40", sponsorship: false });
    await entry({ description: "Old wire", amount: "90", sponsorship: true, on: "2020-01-01" });
    await entry({ description: "Supplier", amount: "50", direction: "out" });

    const actual = await inflows("actual");
    expect(actual).toHaveLength(1);
    expect(actual[0]).toMatchObject({ sourceName: "Sponsor wire", amount: "300.00", source: "register", inflowDate: today() });
    expect((await api.post("/api/budget/inflows", { phase: "actual", sourceName: "X", amount: "1" })).status).toBe(400);
    expect((await api.post("/api/budget/inflows", { phase: "estimate", sourceName: "X", amount: "1" })).status).toBe(201);
    // the VAT of the sponsorship that reached the register is owed, the fee owes none
    expect((await cashFlow()).actual.summary.teamOutflowsCents).toBe(3_300);
  });

  it("goes back to the typed inflows when the register cannot give the BANK", async () => {
    await api.post("/api/budget/inflows", { phase: "actual", sourceName: "Typed", amount: "70" });
    expect((await inflows("actual")).map((i: { sourceName: string }) => i.sourceName)).toEqual(["Typed"]);
  });
});

describe("a payment that paid lines of the budget", () => {
  /** A line the team fund pays 1000 for (plus 22% VAT), bought on `purchaseDate`. */
  async function line(purchaseDate: string | null, item = "Sensor") {
    const { id } = (await api.get("/api/budget/areas/mt-dmt/sheet")).body.projects[0] ?? (await api.post("/api/budget/projects", { areaCode: "mt-dmt", name: "Steering" })).body;
    const team = (await api.get("/api/budget/funds")).body.find((f: { kind: string }) => f.kind === "team");
    const created = await api.post(`/api/budget/projects/${id}/lines`, {
      item,
      figures: { actual: { quantity: 1, unitNetCost: "1000", sponsorType: "none", vatRate: 22, fundIds: [team.id], ...(purchaseDate ? { purchaseDate } : {}) } },
    });
    expect(created.status).toBe(201);
    return created.body.id as number;
  }
  const outflows = async () => (await cashFlow()).actual.summary.teamOutflowsCents as number;
  const pay = (entryId: number, lines: { lineId: number; amount: string }[]) => api.put(`/api/treasury-budget/entries/${entryId}/lines`, { lines });

  it("makes a line count only what is still to pay, on its day if that is to come", async () => {
    await openRegister();
    const sensor = await line(later(20));
    const vat = 22_000;
    expect(await outflows()).toBe(100_000 + vat);

    const bill = await entry({ direction: "out", amount: "400", on: later(-1) });
    expect((await pay(bill.id, [{ lineId: sensor, amount: "400" }])).status).toBe(204);
    expect(await outflows()).toBe(60_000 + vat); // 600 still to pay; the VAT has its own deadline

    const rest = await entry({ direction: "out", amount: "600", on: today() });
    await pay(rest.id, [{ lineId: sensor, amount: "600" }]);
    expect(await outflows()).toBe(vat); // paid in full: the money has already left
  });

  it("counts what is left of a line that should have been paid already from the day after the BANK; a line without payments is as it was", async () => {
    await openRegister();
    const half = await line(later(-10), "Half paid");
    await line(later(-10), "Not linked");
    // both were bought before the BANK day: their purchases are in it already, only the VAT (on its deadline) is still to come
    const before = await outflows();
    const ganttTotal = async () =>
      ((await api.get("/api/budget/views/gantt?phase=actual")).body.teamFund.rows as { outflowAllCents: number }[]).reduce((sum, r) => sum + r.outflowAllCents, 0);
    const ganttBefore = await ganttTotal();

    const bill = await entry({ direction: "out", amount: "400", on: later(-9) });
    await pay(bill.id, [{ lineId: half, amount: "400" }]);
    expect((await outflows()) - before).toBe(60_000); // 600 of "Half paid" has not left yet; "Not linked" stays as it was
    expect((await ganttTotal()) - ganttBefore).toBe(60_000);

    await pay(bill.id, []); // without the link it is as before again
    expect(await outflows()).toBe(before);
  });

  it("ignores the payments when the BANK is written by hand: they are not in it", async () => {
    await api.put("/api/budget/bank", { amount: "100", asOfDate: later(-3) });
    const sensor = await line(later(20));
    await openRegister(); // the register has the BANK now; it is taken away again below
    const bill = await entry({ direction: "out", amount: "400", on: later(-1) });
    await pay(bill.id, [{ lineId: sensor, amount: "400" }]);
    await api.put("/api/treasury/openings", { year, account: "bank", amount: null });
    expect((await api.get("/api/budget/bank")).body.source).toBe("typed");
    expect(await outflows()).toBe(100_000 + 22_000);
  });

  it("shows the lines in the register and what is paid of each, and the payment is a link that goes with the movement", async () => {
    await openRegister();
    const sensor = await line(later(20));
    const bill = await entry({ direction: "out", amount: "400", on: later(-1) });
    await pay(bill.id, [{ lineId: sensor, amount: "250.50" }]);

    const row = (await register()).entries.find((e: { id: number }) => e.id === bill.id);
    expect(row.lines).toEqual([{ lineId: sensor, item: "Sensor", cents: 25_050 }]);
    expect((await api.get("/api/treasury-budget/payable-lines")).body).toEqual([
      { lineId: sensor, item: "Sensor", project: "Steering", teamFundCents: 100_000, teamVatCents: 22_000, totalCents: 122_000, paidCents: 25_050, orderId: null, orderName: null },
    ]);

    await pay(bill.id, []); // taking the links away
    expect((await register()).entries.find((e: { id: number }) => e.id === bill.id).lines).toEqual([]);
    await pay(bill.id, [{ lineId: sensor, amount: "100" }]);
    expect((await api.del(`/api/treasury/entries/${bill.id}`)).status).toBe(204);
    expect((await api.get("/api/treasury-budget/payable-lines")).body[0].paidCents).toBe(0);
  });

  it("refuses what does not add up: more than the payment, more than the line, money in, the same line twice, a line nobody pays", async () => {
    await openRegister();
    const sensor = await line(later(20));
    const other = await line(later(20), "Other");
    const bill = await entry({ direction: "out", amount: "400", on: later(-1) });
    const money = await entry({ amount: "400" });

    expect((await pay(bill.id, [{ lineId: sensor, amount: "250" }, { lineId: other, amount: "200" }])).status).toBe(400); // 450 > 400
    expect((await pay(bill.id, [{ lineId: sensor, amount: "100" }, { lineId: sensor, amount: "100" }])).status).toBe(400);
    expect((await pay(money.id, [{ lineId: sensor, amount: "100" }])).status).toBe(400);
    expect((await pay(bill.id, [{ lineId: 99_999, amount: "100" }])).status).toBe(400);
    expect((await pay(bill.id, [{ lineId: sensor, amount: "0" }])).status).toBe(400);
    expect((await pay(99_999, [{ lineId: sensor, amount: "1" }])).status).toBe(404);

    // two payments can share a line, but never above what the team pays for it: the net 1000,00 and the VAT 220,00
    await pay(bill.id, [{ lineId: sensor, amount: "400" }]);
    const big = await entry({ direction: "out", amount: "900", on: later(-1) });
    expect((await pay(big.id, [{ lineId: sensor, amount: "821" }])).status).toBe(400); // 400 + 821 > 1220
    expect((await pay(big.id, [{ lineId: sensor, amount: "820" }])).status).toBe(204);

    // a payment cannot shrink below its links, nor turn into money in
    expect((await api.patch(`/api/treasury/entries/${bill.id}`, { amount: "300" })).status).toBe(409);
    expect((await api.patch(`/api/treasury/entries/${bill.id}`, { direction: "in" })).status).toBe(409);
    expect((await api.patch(`/api/treasury/entries/${bill.id}`, { amount: "450" })).status).toBe(200);
  });

  it("keeps its links while the budget is off: it still cannot shrink below them nor turn into money in", async () => {
    await openRegister();
    const sensor = await line(later(20));
    const bill = await entry({ direction: "out", amount: "400", on: later(-1) });
    expect((await pay(bill.id, [{ lineId: sensor, amount: "400" }])).status).toBe(204);

    expect((await api.patch("/api/modules/budget", { enabled: false })).status).toBe(204);
    expect((await api.patch(`/api/treasury/entries/${bill.id}`, { amount: "300" })).status).toBe(409);
    expect((await api.patch(`/api/treasury/entries/${bill.id}`, { direction: "in" })).status).toBe(409);
    expect((await api.patch(`/api/treasury/entries/${bill.id}`, { amount: "450" })).status).toBe(200);
  });

  it("is for the treasury and the admins, and not for a closed season", async () => {
    await openRegister();
    const sensor = await line(later(20));
    const bill = await entry({ direction: "out", amount: "400", on: later(-1) });
    for (const person of [PM, SP]) {
      expect((await api.as(person).put(`/api/treasury-budget/entries/${bill.id}/lines`, { lines: [] })).status).toBe(403);
      expect((await api.as(person).get("/api/treasury-budget/payable-lines")).status).toBe(403);
    }
    expect((await api.as(TREASURER).put(`/api/treasury-budget/entries/${bill.id}/lines`, { lines: [{ lineId: sensor, amount: "10" }] })).status).toBe(204);

    const season = (await api.get("/api/seasons/current")).body;
    await api.patch(`/api/seasons/${season.id}`, { readOnly: true });
    expect((await pay(bill.id, [])).status).toBe(409);
  });
});

describe("a payment covers the net first and then the VAT, in the forecast", () => {
  // a line of 1000,00 + 22% bought 10 days ago: the net is in the past, the VAT is due after the BANK day
  async function bought(purchaseDate: string) {
    const { id } = (await api.post("/api/budget/projects", { areaCode: "mt-dmt", name: "Steering" })).body;
    const team = (await api.get("/api/budget/funds")).body.find((f: { kind: string }) => f.kind === "team");
    const created = await api.post(`/api/budget/projects/${id}/lines`, {
      item: "Sensor",
      figures: { actual: { quantity: 1, unitNetCost: "1000", sponsorType: "none", vatRate: 22, fundIds: [team.id], purchaseDate } },
    });
    return created.body.id as number;
  }
  const outflows = async () => (await cashFlow()).actual.summary.teamOutflowsCents as number;

  it("the gross at once leaves nothing to count, not even the VAT on its deadline; the net alone leaves the VAT", async () => {
    await openRegister();
    const lineId = await bought(later(-10));
    const before = await outflows(); // the VAT (220,00) is still to come
    const net = await entry({ direction: "out", amount: "1000", on: later(-1) });
    await api.put(`/api/treasury-budget/entries/${net.id}/lines`, { lines: [{ lineId, amount: "1000" }] });
    expect(await outflows()).toBe(before); // the net was past and in the BANK; the VAT stays
    const vat = await entry({ direction: "out", amount: "220", on: today() });
    await api.put(`/api/treasury-budget/entries/${vat.id}/lines`, { lines: [{ lineId, amount: "220" }] });
    expect(await outflows()).toBe(before - 22_000); // the VAT is paid too: no longer counted on its deadline
  });
});

describe("TO PAY: what the team still owes of the lines bought", () => {
  async function bought(purchaseDate: string | null, item = "Sensor", net = "1000") {
    const projects = (await api.get("/api/budget/areas/mt-dmt/sheet")).body.projects;
    const { id } = projects[0] ?? (await api.post("/api/budget/projects", { areaCode: "mt-dmt", name: "Steering" })).body;
    const team = (await api.get("/api/budget/funds")).body.find((f: { kind: string }) => f.kind === "team");
    const created = await api.post(`/api/budget/projects/${id}/lines`, {
      item,
      category: "Asset",
      figures: { actual: { quantity: 1, unitNetCost: net, sponsorType: "none", vatRate: 22, fundIds: [team.id], ...(purchaseDate ? { purchaseDate } : {}) } },
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    return created.body.id as number;
  }
  const toPay = async (query = "") => (await api.get(`/api/treasury-budget/to-pay${query}`)).body;
  const pay = (body: object) => api.post("/api/treasury-budget/to-pay/pay", { on: today(), account: "bank", ...body });

  it("lists a line bought and not paid with the net and the VAT, and the Voce its category starts from", async () => {
    const lineId = await bought(later(-3));
    const voce = (await api.get("/api/treasury/categories")).body.find((c: { name: string }) => c.name === "1.1 Attrezzature");
    const asset = (await api.get("/api/treasury-budget/category-voci")).body.find((c: { name: string }) => c.name === "Asset");
    expect((await api.put(`/api/treasury-budget/category-voci/${asset.categoryId}`, { voceId: voce.id })).status).toBe(204);

    const { rows, lastMethodId } = await toPay();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ lineId, item: "Sensor", status: "due", teamFundCents: 100_000, teamVatCents: 22_000, dueCents: 122_000, daysWaiting: 3, suggestedCategoryId: voce.id });
    expect(lastMethodId).toBeNull();
    // taking the Voce away
    await api.put(`/api/treasury-budget/category-voci/${asset.categoryId}`, { voceId: null });
    expect((await toPay()).rows[0].suggestedCategoryId).toBeNull();
  });

  it("Pay makes the payment in the register, tied to the line, and the line is gone from the list", async () => {
    const lineId = await bought(later(-3));
    const method = (await api.get("/api/treasury/methods")).body[0];
    const paid = await pay({ methodId: method.id, lines: [{ lineId, amount: "1220" }] });
    expect(paid.status).toBe(201);
    expect(paid.body).toMatchObject({ cents: -122_000, account: "bank", methodId: method.id, description: "Sensor" });

    expect((await toPay()).rows).toEqual([]);
    const row = (await api.get(`/api/treasury/register?year=${today().slice(0, 4)}`)).body.entries.find((e: { id: number }) => e.id === paid.body.id);
    expect(row.lines).toEqual([{ lineId, item: "Sensor", cents: 122_000 }]);
    expect((await api.get("/api/treasury-budget/to-pay")).body.lastMethodId).toBe(method.id); // the next payment starts from it
  });

  it("pays in part: the rest of the net and the VAT stay in the list; the net comes first", async () => {
    const lineId = await bought(later(-3));
    await pay({ lines: [{ lineId, amount: "600" }] });
    expect((await toPay()).rows[0]).toMatchObject({ status: "partial", paidCents: 60_000, unpaidFundCents: 40_000, unpaidVatCents: 22_000, dueCents: 62_000 });
    await pay({ lines: [{ lineId, amount: "400" }] });
    expect((await toPay()).rows[0]).toMatchObject({ unpaidFundCents: 0, unpaidVatCents: 22_000, dueCents: 22_000 });
    expect((await pay({ lines: [{ lineId, amount: "220.01" }] })).status).toBe(400); // more than what is left
    expect((await pay({ lines: [{ lineId, amount: "220" }] })).status).toBe(201);
    expect((await toPay()).rows).toEqual([]);
  });

  it("one payment for several lines: one movement of money out as big as they add up to, with a link for each", async () => {
    const a = await bought(later(-3), "Sensor A", "100");
    const b = await bought(later(-2), "Cable B", "50");
    const paid = await pay({ description: "Invoice 17", lines: [{ lineId: a, amount: "122" }, { lineId: b, amount: "61" }] });
    expect(paid.status).toBe(201);
    expect(paid.body).toMatchObject({ cents: -18_300, description: "Invoice 17" });
    const row = (await api.get(`/api/treasury/register?year=${today().slice(0, 4)}`)).body.entries.find((e: { id: number }) => e.id === paid.body.id);
    expect(row.lines.map((l: { item: string; cents: number }) => [l.item, l.cents])).toEqual([["Sensor A", 12_200], ["Cable B", 6_100]]);
    // with no description it takes the names of the lines
    const c = await bought(later(-1), "Fan C", "10");
    const d = await bought(later(-1), "Fan D", "10");
    expect((await pay({ lines: [{ lineId: c, amount: "12.2" }, { lineId: d, amount: "12.2" }] })).body.description).toBe("Fan C, Fan D");
  });

  it("refuses what does not add up, and leaves the register as it was: all or nothing", async () => {
    const a = await bought(later(-3), "Sensor A", "100");
    const b = await bought(later(-2), "Cable B", "50");
    const count = async () => (await api.get(`/api/treasury/register?year=${today().slice(0, 4)}`)).body.entries.length;
    const before = await count();
    expect((await pay({ lines: [{ lineId: a, amount: "122" }, { lineId: b, amount: "61.01" }] })).status).toBe(400); // the second is too much
    expect((await pay({ lines: [{ lineId: a, amount: "10" }, { lineId: a, amount: "10" }] })).status).toBe(400); // twice
    expect((await pay({ lines: [{ lineId: a, amount: "0" }] })).status).toBe(400);
    expect((await pay({ lines: [] })).status).toBe(400);
    expect((await pay({ lines: [{ lineId: 99_999, amount: "1" }] })).status).toBe(404);
    expect((await pay({ on: "nope", lines: [{ lineId: a, amount: "1" }] })).status).toBe(400);
    expect(await count()).toBe(before);
  });

  it("is seen by who keeps the budget and paid by the treasury and the admins, and a closed season takes no payment", async () => {
    const lineId = await bought(later(-3));
    expect((await api.as({ email: "viewer@team.test", role: "viewer" }).get("/api/treasury-budget/to-pay")).status).toBe(403);
    for (const person of [PM, SP]) {
      const as = api.as(person);
      // they see what is to pay (to group it into orders), without the method of the last payment, and they do not pay
      const seen = await as.get("/api/treasury-budget/to-pay");
      expect(seen.status).toBe(200);
      expect(seen.body.lastMethodId).toBeNull();
      expect((await as.post("/api/treasury-budget/to-pay/pay", { on: today(), account: "bank", lines: [{ lineId, amount: "1" }] })).status).toBe(403);
      expect((await as.get("/api/treasury-budget/to-link")).status).toBe(403);
      expect((await as.get("/api/treasury-budget/category-voci")).status).toBe(403);
    }
    expect((await api.as(TREASURER).get("/api/treasury-budget/to-pay")).status).toBe(200);
    const season = (await api.get("/api/seasons/current")).body;
    await api.patch(`/api/seasons/${season.id}`, { readOnly: true });
    expect((await pay({ lines: [{ lineId, amount: "1" }] })).status).toBe(409);
  });

  it("offers the payments that pay no line yet, newest first, and not the money in or the ones already tied", async () => {
    const lineId = await bought(later(-3));
    await openRegister();
    const loose = await entry({ direction: "out", amount: "30", description: "Loose", on: later(-2) });
    const tied = await entry({ direction: "out", amount: "100", description: "Tied", on: later(-1) });
    await entry({ direction: "in", amount: "50", description: "Money in", on: later(-1) });
    await api.put(`/api/treasury-budget/entries/${tied.id}/lines`, { lines: [{ lineId, amount: "100" }] });
    const list = (await api.get("/api/treasury-budget/to-link")).body;
    expect(list.map((e: { description: string }) => e.description)).toEqual(["Loose"]);
    expect(list[0]).toMatchObject({ id: loose.id, cents: -3_000, lines: [] });
  });

  it("refuses a Voce that does not exist as the default of a category", async () => {
    const asset = (await api.get("/api/treasury-budget/category-voci")).body.find((c: { name: string }) => c.name === "Asset");
    expect((await api.put(`/api/treasury-budget/category-voci/${asset.categoryId}`, { voceId: 99_999 })).status).toBe(400);
    expect((await api.put("/api/treasury-budget/category-voci/99999", { voceId: null })).status).toBe(404);
  });
});

describe("the addresses", () => {
  it("are the register's (/api/treasury) and the bridge's (/api/treasury-budget): the old ones are gone, with no redirect", async () => {
    for (const old of ["/api/cash/register", "/api/cash/to-pay", "/api/cash/payable-lines", "/api/cash/category-defaults", "/api/budget/inflows/receivable", "/api/budget/inflows/related?inflowId=1"]) {
      expect((await api.get(old)).status, old).toBe(404);
    }
    expect((await api.get("/api/treasury/register")).status).toBe(200);
    expect((await api.get("/api/treasury-budget/to-pay")).status).toBe(200);
    expect((await api.get("/api/treasury-budget/category-voci")).status).toBe(200);
  });
});

describe("an account added in Settings (docs/registro-di-cassa.md, §4.1)", () => {
  async function bought(item = "Sensor") {
    const { id } = (await api.post("/api/budget/projects", { areaCode: "mt-dmt", name: "Steering" })).body;
    const team = (await api.get("/api/budget/funds")).body.find((f: { kind: string }) => f.kind === "team");
    const created = await api.post(`/api/budget/projects/${id}/lines`, {
      item,
      category: "Asset",
      figures: { actual: { quantity: 1, unitNetCost: "100", sponsorType: "none", vatRate: 22, fundIds: [team.id], purchaseDate: later(-3) } },
    });
    return created.body.id as number;
  }
  const satispay = async () => (await api.post("/api/treasury/accounts", { name: "Satispay" })).body as { id: number; key: string };

  it("pays a line and receives an inflow; a closed one does neither", async () => {
    const account = await satispay();
    const lineId = await bought();
    const paid = await api.post("/api/treasury-budget/to-pay/pay", { on: today(), account: account.key, lines: [{ lineId, amount: "122" }] });
    expect(paid.status).toBe(201);
    expect(paid.body).toMatchObject({ account: "satispay", cents: -12_200 });
    const gala = await inflow({ amount: "50", sponsorship: false });
    expect((await api.post(`/api/treasury-budget/inflows/${gala.id}/receive`, { on: later(-1), account: account.key })).status).toBe(204);
    expect((await register()).closing.satispay).toBe(-12_200 + 5_000);

    await api.patch(`/api/treasury/accounts/${account.id}`, { closed: true });
    const other = await bought("Wheel");
    expect((await api.post("/api/treasury-budget/to-pay/pay", { on: today(), account: account.key, lines: [{ lineId: other, amount: "1" }] })).status).toBe(409);
    const late = await inflow({ amount: "60", sponsorship: false, sourceName: "Late" });
    expect((await api.post(`/api/treasury-budget/inflows/${late.id}/receive`, { on: later(-1), account: account.key })).status).toBe(409);
    expect((await api.post(`/api/treasury-budget/inflows/${late.id}/receive`, { on: later(-1), account: "wallet" })).status).toBe(400);
  });

  it("is in the BANK of CASH FLOW while it counts in the total", async () => {
    await openRegister();
    const account = await satispay();
    await entry({ account: account.key, amount: "40" });
    expect((await cashFlow()).bank.amountCents).toBe(100_000 + 4_000);
    expect((await api.patch(`/api/treasury/accounts/${account.id}`, { inTotal: false })).status).toBe(204);
    expect((await cashFlow()).bank.amountCents).toBe(100_000);
  });
});

describe("the sheet of the treasury put in the place of a year", () => {
  const lineOf = async (item: string) => {
    const project = (await api.post("/api/budget/projects", { areaCode: "sw", name: item })).body.id;
    const team = (await api.get("/api/budget/funds")).body.find((f: { kind: string }) => f.kind === "team").id;
    return (await api.post(`/api/budget/projects/${project}/lines`, { item, figures: { actual: { quantity: 1, unitNetCost: "100", sponsorType: "none", vatRate: 22, fundIds: [team], purchaseDate: today() } } })).body.id as number;
  };
  const sheetRow = (row: number, description: string, account: string, cents: number) => ({ row, on: today(), description, category: null, method: null, invoiceChecked: false, account, cents });
  const body = (rows: object[]) => ({ sheetName: "movimenti cassa e banca", opening: null, rows, year });
  const paidOf = async () => (await register()).entries.map((e: any) => [e.description, e.account, e.cents, e.inflow?.sourceName ?? e.lines.map((l: any) => l.item).join()]);

  it("keeps the ties to the budget, also of a movement the sheet has on another account or in other words; one it does not have is told before", async () => {
    await openRegister();
    const [bolts, tubes] = [await lineOf("Bolts"), await lineOf("Tubes")];
    const pay = (lineId: number, amount: string) => api.post("/api/treasury-budget/to-pay/pay", { on: today(), account: "bank", lines: [{ lineId, amount }] });
    await pay(bolts, "122");
    await pay(tubes, "50");
    const gala = await inflow({ amount: "500", sponsorship: false });
    await api.post(`/api/treasury-budget/inflows/${gala.id}/receive`, { on: today(), account: "bank", amount: "480" });
    await entry({ description: "Twice", amount: "7" });

    const rows = [sheetRow(5, "Bolts of the shop", "PayPal", -12_200), sheetRow(6, "Twin of the bolts", "Banca", -9_900), sheetRow(7, "Gala", "Banca", 48_000)];
    expect((await api.post("/api/treasury/import/preview", body(rows))).body.tied).toEqual({ kept: 2, lost: [expect.objectContaining({ cents: -5_000 })] });

    const done = await api.post("/api/treasury/import", { ...body(rows), mode: "replace", confirmYear: year });
    expect(done.body).toMatchObject({ kept: 2, added: 1, deleted: 2 });
    expect((await paidOf()).sort()).toEqual([["Bolts of the shop", "paypal", -12_200, "Bolts"], ["Gala", "bank", 48_000, "Acme"], ["Twin of the bolts", "bank", -9_900, ""]]);
    const toPay = (await api.get("/api/treasury-budget/to-pay")).body.rows;
    expect(toPay.map((r: any) => [r.item, r.dueCents])).toEqual([["Tubes", 12_200]]);
  });
});
