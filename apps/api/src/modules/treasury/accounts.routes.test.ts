import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { resetData, testApp } from "../../../test/helpers";

// The accounts of the register as a list of Settings (docs/registro-di-cassa.md, §4.1): added, renamed, ordered, closed and deleted
// without touching the movements, which hold the key of their account.

const api = testApp();
afterAll(() => api.close());
beforeEach(resetData);

const TREASURER = { email: "treasury@team.test", role: "pm" as const, treasury: true };
const SP = { email: "sp@team.test", role: "pm" as const, sponsors: true };
const PM = { email: "pm@team.test", role: "pm" as const, areas: ["mt-dmt"] };
const VIEWER = { email: "viewer@team.test", role: "viewer" as const };

interface AccountRow { id: number; key: string; name: string; inTotal: boolean; closed: boolean; usedBy: number; lastIn: boolean; lastOut: boolean }
const accounts = async () => (await api.get("/api/treasury/accounts")).body as AccountRow[];
const addAccount = async (name: string, inTotal?: boolean) => {
  const created = await api.post("/api/treasury/accounts", { name, inTotal });
  expect(created.status).toBe(201);
  return created.body as AccountRow;
};
const move = (body: object = {}) => api.post("/api/treasury/entries", { on: "2026-03-10", description: "Test", account: "bank", direction: "in", amount: "10.00", ...body });
const register = async (year = 2026) => (await api.get(`/api/treasury/register?year=${year}`)).body;

describe("who keeps the accounts", () => {
  it("the treasury and the admins; a project manager without the box, one with the sponsors box and a viewer cannot", async () => {
    expect((await api.as(TREASURER).post("/api/treasury/accounts", { name: "Satispay" })).status).toBe(201);
    const id = (await accounts()).at(-1)!.id;
    for (const person of [PM, SP, VIEWER]) {
      const as = api.as(person);
      const answers = [
        await as.get("/api/treasury/accounts"),
        await as.post("/api/treasury/accounts", { name: "Other" }),
        await as.patch(`/api/treasury/accounts/${id}`, { name: "Other" }),
        await as.del(`/api/treasury/accounts/${id}`),
        await as.put("/api/treasury/accounts/order", { ids: [id] }),
      ];
      expect(answers.map((a) => a.status)).toEqual([403, 403, 403, 403, 403]);
    }
  });
});

describe("the list of the accounts", () => {
  it("starts with Cassa and Banca in the total and Paypal apart", async () => {
    expect((await accounts()).map((a) => [a.key, a.name, a.inTotal, a.closed])).toEqual([
      ["cash", "CASSA", true, false],
      ["bank", "BANCA", true, false],
      ["paypal", "PAYPAL", false, false],
    ]);
  });

  it("adds one at the end, counting in the total, with a key made of its name that renaming does not change", async () => {
    const satispay = await addAccount("Conto Satispay");
    expect(satispay).toMatchObject({ key: "conto-satispay", name: "Conto Satispay", inTotal: true, closed: false });
    expect((await move({ account: "conto-satispay" })).status).toBe(201);
    expect((await api.patch(`/api/treasury/accounts/${satispay.id}`, { name: "Satispay" })).status).toBe(204);
    expect((await accounts()).at(-1)).toMatchObject({ key: "conto-satispay", name: "Satispay", usedBy: 1 });
    expect((await register()).entries[0].account).toBe("conto-satispay");
  });

  it("refuses a name that is there already, whatever the capitals", async () => {
    expect((await api.post("/api/treasury/accounts", { name: "banca" })).status).toBe(409);
    const satispay = await addAccount("Satispay");
    expect((await api.patch(`/api/treasury/accounts/${satispay.id}`, { name: "PAYPAL" })).status).toBe(409);
    expect((await api.post("/api/treasury/accounts", { name: "" })).status).toBe(400);
  });

  it("orders the columns of the register as the list", async () => {
    const ids = (await accounts()).map((a) => a.id).reverse();
    expect((await api.put("/api/treasury/accounts/order", { ids })).status).toBe(204);
    expect((await register()).accounts.map((a: { key: string }) => a.key)).toEqual(["paypal", "bank", "cash"]);
    expect((await api.put("/api/treasury/accounts/order", { ids: ids.slice(1) })).status).toBe(400);
  });

  it("deletes one that nothing uses; one with a movement or an opening balance is closed instead", async () => {
    const unused = await addAccount("Unused");
    expect((await api.del(`/api/treasury/accounts/${unused.id}`)).status).toBe(204);
    const moved = await addAccount("Moved");
    await move({ account: "moved" });
    expect((await api.del(`/api/treasury/accounts/${moved.id}`)).status).toBe(409);
    const opened = await addAccount("Opened");
    await api.put("/api/treasury/openings", { year: 2026, account: "opened", amount: "5" });
    expect((await api.del(`/api/treasury/accounts/${opened.id}`)).status).toBe(409);
    expect((await api.del("/api/treasury/accounts/99999")).status).toBe(404);
  });

  it("says which account has the newest money in and the newest money out (by day), for the forms to propose it", async () => {
    await move({ account: "cash", direction: "in", on: "2026-03-10" });
    await move({ account: "paypal", direction: "in", on: "2026-03-01" }); // added later, but older
    await move({ account: "bank", direction: "out", on: "2026-02-01" });
    const flags = (await accounts()).map((a) => [a.key, a.lastIn, a.lastOut]);
    expect(flags).toEqual([["cash", true, false], ["bank", false, true], ["paypal", false, false]]);
  });

  it("never gives a new account the key of one that was deleted: the History of its movements keeps that key", async () => {
    const first = await addAccount("Satispay");
    await api.del(`/api/treasury/accounts/${first.id}`);
    expect((await addAccount("Satispay")).key).toBe("satispay-2");
  });
});

describe("a movement and its account", () => {
  it("goes only on an account that exists and is open", async () => {
    expect((await move({ account: "wallet" })).status).toBe(400);
    const satispay = await addAccount("Satispay");
    await api.patch(`/api/treasury/accounts/${satispay.id}`, { closed: true });
    const refused = await move({ account: "satispay" });
    expect(refused.status).toBe(409);
    expect(refused.body.error).toContain("closed");
  });

  it("that is on a closed account can still change, if it stays there; it can leave it, not come back", async () => {
    const satispay = await addAccount("Satispay");
    const old = (await move({ account: "satispay" })).body;
    await api.patch(`/api/treasury/accounts/${satispay.id}`, { closed: true });
    expect((await api.patch(`/api/treasury/entries/${old.id}`, { description: "Changed", account: "satispay" })).status).toBe(200);
    expect((await api.patch(`/api/treasury/entries/${old.id}`, { account: "bank" })).status).toBe(200);
    expect((await api.patch(`/api/treasury/entries/${old.id}`, { account: "satispay" })).status).toBe(409);
  });
});

describe("the register with an account added", () => {
  it("gives its balance after every movement and in the total only if it counts there", async () => {
    await api.put("/api/treasury/openings", { year: 2026, account: "bank", amount: "100" });
    const satispay = await addAccount("Satispay");
    await move({ account: "satispay", amount: "40" });
    await move({ account: "paypal", amount: "7", on: "2026-03-11" });
    const counted = await register();
    expect(counted.closing).toEqual({ cash: 0, bank: 10_000, paypal: 700, satispay: 4_000 });
    expect(counted.total.closing).toBe(14_000);
    expect(counted.entries.map((e: { total: number }) => e.total)).toEqual([14_000, 14_000]);

    await api.patch(`/api/treasury/accounts/${satispay.id}`, { inTotal: false });
    const apart = await register();
    expect(apart.total.closing).toBe(10_000);
    expect(apart.accounts.find((a: { key: string }) => a.key === "satispay")).toMatchObject({ name: "Satispay", inTotal: false, closed: false, shown: true });
  });

  it("shows the columns of a closed account only where it has a movement or a balance", async () => {
    const satispay = await addAccount("Satispay");
    await move({ account: "satispay", on: "2025-05-05" });
    await move({ account: "satispay", on: "2025-05-06", direction: "out" });
    await api.patch(`/api/treasury/accounts/${satispay.id}`, { closed: true });
    const shown = async (year: number) => (await register(year)).accounts.find((a: { key: string }) => a.key === "satispay").shown;
    expect(await shown(2025)).toBe(true); // its movements
    expect(await shown(2026)).toBe(false); // nothing, and it holds 0
    await move({ account: "bank", on: "2025-05-07" });
    await api.put("/api/treasury/openings", { year: 2026, account: "satispay", amount: "3" });
    expect(await shown(2026)).toBe(true); // it holds 3
  });

  it("takes its opening when a year is added, and refuses an account that does not exist", async () => {
    await addAccount("Satispay");
    expect((await api.post("/api/treasury/years", { year: 2030, openings: { satispay: "12.5", bank: "1" } })).status).toBe(201);
    expect((await register(2030)).openings[0].balances).toMatchObject({ satispay: 1_250, bank: 100 });
    expect((await api.post("/api/treasury/years", { year: 2031, openings: { wallet: "1" } })).status).toBe(400);
    expect((await register()).years).not.toContain(2031);
  });
});

describe("Ctrl+Z on the accounts", () => {
  it("takes back an account added, and puts back one deleted", async () => {
    const created = await api.post("/api/treasury/accounts", { name: "Satispay" });
    const ids = String(created.headers["x-change-ids"]).split(",").map(Number);
    expect((await api.post("/api/changes/undo", { ids })).status).toBe(200);
    expect((await accounts()).map((a) => a.key)).toEqual(["cash", "bank", "paypal"]);

    const again = await addAccount("Wallet");
    const deleted = await api.del(`/api/treasury/accounts/${again.id}`);
    expect((await api.post("/api/changes/undo", { ids: String(deleted.headers["x-change-ids"]).split(",").map(Number) })).status).toBe(200);
    expect((await accounts()).at(-1)).toMatchObject({ key: "wallet", name: "Wallet" });
  });
});
