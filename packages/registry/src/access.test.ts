import { describe, expect, it } from "vitest";
import { canSeeTable, groupsOf, groupViews, personOf, recordPermission, tablePermission, viewerFor, type Viewer } from "./access";
import { openRegistry } from "./compute";
import { teamRegistry } from "./testing";
import type { AccessRule } from "./types";

// The permissions beyond the cases of registry.test.ts: the edges the mutation testing found unchecked (docs/collaudo.md).
const { snapshot, f, PEOPLE } = teamRegistry();
const withRules = (rules: AccessRule[]) => openRegistry({ ...snapshot, tables: snapshot.tables.map((t) => (t.id === PEOPLE ? { ...t, access: rules } : t)) });
const nobody: Viewer = { userId: null, email: null, isAdmin: false, personId: null, groups: [] };

describe("who is looking", () => {
  const reg = openRegistry(snapshot);

  it("finds the person whatever the spaces and the case of the email", () => {
    expect(personOf(reg, "  Anna.Bianchi@TEAM.test  ")).toBe(10);
    expect(personOf(reg, "")).toBeNull();
    expect(personOf(reg, null)).toBeNull();
  });

  it("knows nobody without a people table, without its email field, or with an email field of another table", () => {
    const settings = (s: Partial<typeof snapshot.settings>) => openRegistry({ ...snapshot, settings: { ...snapshot.settings, ...s } });
    expect(personOf(settings({ peopleTableId: null }), "anna.bianchi@team.test")).toBeNull();
    expect(personOf(settings({ emailFieldId: null }), "anna.bianchi@team.test")).toBeNull();
    expect(personOf(settings({ emailFieldId: f.certDate.id }), "anna.bianchi@team.test")).toBeNull();
    expect(groupViews(settings({ peopleTableId: null }))).toEqual([]);
  });

  it("a group is a grid view of the people table marked as a group, nothing else", () => {
    const views = [
      ...snapshot.views,
      { id: 4, tableId: PEOPLE, name: "Not a group", type: "grid" as const, position: 4, slug: null, config: {} },
      { id: 5, tableId: PEOPLE, name: "A board", type: "kanban" as const, position: 5, slug: null, config: { group: true } },
    ];
    expect(groupViews(openRegistry({ ...snapshot, views })).map((v) => v.id)).toEqual([1, 2, 3]);
  });

  it("nobody signed in has no person and no groups", () => {
    expect(viewerFor(reg, null)).toEqual(nobody);
    expect(groupsOf(reg, null)).toEqual([]);
    expect(groupsOf(reg, 999)).toEqual([]);
  });
});

describe("what the rules give", () => {
  const luca = (reg: ReturnType<typeof withRules>) => viewerFor(reg, { id: 5, email: "luca.verdi@team.test", isAdmin: false });

  it("a rule for everybody is for who signs in, not for nobody", () => {
    const reg = withRules([{ who: { kind: "everyone" }, level: "read" }]);
    const table = reg.table(PEOPLE)!;
    expect(tablePermission(reg, table, luca(reg)).level).toBe("read");
    expect(tablePermission(reg, table, nobody).level).toBeNull();
    expect(canSeeTable(reg, table, nobody)).toBe(false);
  });

  it("the highest level wins whatever the order of the rules, and a group may manage", () => {
    const reg = withRules([
      { who: { kind: "group", groupId: 1 }, level: "manage" },
      { who: { kind: "everyone" }, level: "read" },
    ]);
    expect(tablePermission(reg, reg.table(PEOPLE)!, luca(reg)).level).toBe("manage");
  });

  it("a rule of a group the person is not in gives nothing", () => {
    const reg = withRules([{ who: { kind: "group", groupId: 3 }, level: "edit" }]);
    expect(tablePermission(reg, reg.table(PEOPLE)!, luca(reg)).level).toBeNull();
    expect(canSeeTable(reg, reg.table(PEOPLE)!, luca(reg))).toBe(false);
  });

  it("a rule on one's own records needs a person, and a link that is a link", () => {
    const reg = withRules([{ who: { kind: "self" }, level: "edit" }]);
    const table = reg.table(PEOPLE)!;
    const stranger = viewerFor(reg, { id: 8, email: "stranger@else.test", isAdmin: false });
    expect(recordPermission(reg, table, reg.record(11)!, stranger).level).toBeNull();
    expect(canSeeTable(reg, table, stranger)).toBe(false);
    const byText = withRules([{ who: { kind: "self", linkFieldId: f.name.id }, level: "edit" }]);
    expect(recordPermission(byText, byText.table(PEOPLE)!, byText.record(11)!, luca(byText)).level).toBeNull();
  });

  it("the admins see every field and change every field that is not worked out", () => {
    const reg = withRules([]);
    const admin = viewerFor(reg, { id: 1, email: "admin@team.test", isAdmin: true });
    const p = tablePermission(reg, reg.table(PEOPLE)!, admin);
    expect([...p.visible].sort()).toEqual(reg.fieldsOf(PEOPLE).map((x) => x.id).sort());
    expect(p.writable.has(f.cf.id)).toBe(true);
    expect(p.writable.has(f.fullName.id)).toBe(false);
  });
});

describe("a table of the site", () => {
  const reg = openRegistry({ ...snapshot, tables: snapshot.tables.map((t) => (t.id === PEOPLE ? { ...t, fixed: "people", access: [{ who: { kind: "everyone" }, level: "manage" }] } : t)) });
  const table = reg.table(PEOPLE)!;

  it("is seen by who its owner says, not by the rules nor by being an admin, and only read here", () => {
    const reader = { ...viewerFor(reg, { id: 5, email: "luca.verdi@team.test", isAdmin: false }), fixed: { [PEOPLE]: "edit" as const } };
    expect(canSeeTable(reg, table, reader)).toBe(true);
    expect(tablePermission(reg, table, reader)).toMatchObject({ level: "edit" });
    expect(tablePermission(reg, table, reader).visible.size).toBe(reg.fieldsOf(PEOPLE).length);
    expect(tablePermission(reg, table, reader).writable.size).toBe(0);
    expect(recordPermission(reg, table, reg.record(10)!, reader).level).toBe("read");

    const admin = viewerFor(reg, { id: 1, email: "admin@team.test", isAdmin: true });
    expect(canSeeTable(reg, table, admin)).toBe(false);
    expect(tablePermission(reg, table, admin)).toMatchObject({ level: null });
    expect(tablePermission(reg, table, admin).visible.size).toBe(0);
    expect(recordPermission(reg, table, reg.record(10)!, admin).level).toBeNull();
  });
});
