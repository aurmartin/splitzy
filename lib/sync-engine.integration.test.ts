import { syncQueue, tables } from "@/lib/db/schema";
import { ExpensesRepository } from "@/lib/expenses/repository";
import { encodeGroup, getGroupRow, importGroup } from "@/lib/groups";
import { MAX_ROWS } from "@/lib/supabase-connector";
import { admin, createTestUser } from "@/test/integration/supabase";
import type { TestUser } from "@/test/integration/supabase";
import { createTestExpenses, createTestGroup, renameGroup, signIn, waitUntil } from "@/test/integration/utils";
import { System } from "@/lib/system";
import { buildExpense, buildGroup } from "@/test/factories";
import { createDatabase } from "@/test/test-utils";
import { eq } from "drizzle-orm";

jest.unmock("@/lib/supabase-connector");

const sortedIds = (rows: { id: string }[]) => rows.map(({ id }) => id).sort();

describe("SyncEngine", () => {
  let user: TestUser;
  let system: System;

  const localExpenses = (groupId: string) =>
    system.db.select().from(tables.expenses).where(eq(tables.expenses.groupId, groupId)).all();

  const waitForEmptyQueue = async () => {
    if (!(await waitUntil(() => system.db.select().from(syncQueue).all().length === 0, 5000))) {
      throw new Error("The sync queue was never emptied");
    }
  };

  beforeEach(async () => {
    user = await createTestUser();
    system = new System(createDatabase());
    await system.setSession(await signIn(user));
  });

  afterEach(async () => {
    await system.dispose();
  });

  it("pushes local changes to Supabase", async () => {
    const group = buildGroup();
    const expense = buildExpense(group);

    await system.syncEngine.insert(tables.groups, group.id, encodeGroup(group));
    await ExpensesRepository.insertExpense(system, expense);
    await waitForEmptyQueue();

    const { data: groups } = await admin.from("groups").select().eq("id", group.id);
    const { data: expenses } = await admin.from("expenses").select().eq("id", expense.id);
    expect(groups).toEqual([expect.objectContaining({ name: group.name, createdBy: user.id })]);
    expect(expenses).toEqual([expect.objectContaining({ title: expense.title, groupId: group.id })]);
  });

  it("pulls Supabase rows into the local database", async () => {
    const group = await createTestGroup(user);
    const [expense] = await createTestExpenses(group);

    await system.syncEngine.sync();

    expect(getGroupRow(system, group.id)).toEqual(group);
    expect(ExpensesRepository.getExpense(system, expense.id)).toEqual(expense);
  });

  it("pulls the changes since the previous sync, a soft deleted expense with its deletedAt", async () => {
    const group = await createTestGroup(user);
    const [expense] = await createTestExpenses(group);
    await system.syncEngine.sync();

    const deletedAt = "2026-02-01T00:00:00.000Z";
    await admin.from("expenses").update({ deletedAt }).eq("id", expense.id);
    const pullChanges = jest.spyOn(system.supabaseConnector, "pullChanges");
    await system.syncEngine.sync();

    expect(pullChanges).toHaveBeenCalledWith(expect.stringMatching(/^\d+$/));
    const [localExpense] = localExpenses(group.id);
    expect(new Date(localExpense.deletedAt!)).toEqual(new Date(deletedAt));
  });

  it("removes a group another member soft deleted, with its expenses", async () => {
    const group = await createTestGroup(user);
    await createTestExpenses(group, 2);
    await system.syncEngine.sync();
    expect(localExpenses(group.id)).toHaveLength(2);

    await admin.from("groups").update({ deletedAt: new Date().toISOString() }).eq("id", group.id);
    await system.syncEngine.sync();

    expect(getGroupRow(system, group.id)).toBeUndefined();
    expect(localExpenses(group.id)).toEqual([]);
  });

  it("removes a group left on another device, with its expenses", async () => {
    const group = await createTestGroup(user);
    await createTestExpenses(group);
    await system.syncEngine.sync();
    expect(localExpenses(group.id)).toHaveLength(1);

    await admin.from("members").delete().eq("user_id", user.id).eq("group_id", group.id);
    await system.syncEngine.sync();

    expect(getGroupRow(system, group.id)).toBeUndefined();
    expect(localExpenses(group.id)).toEqual([]);
  });

  it("adds a group joined on another device with all its expenses, even renamed after the cursor", async () => {
    const group = await createTestGroup(await createTestUser());
    const expenses = await createTestExpenses(group, MAX_ROWS + 1);
    await system.syncEngine.sync();
    expect(getGroupRow(system, group.id)).toBeUndefined();

    await admin.from("members").insert({ user_id: user.id, group_id: group.id });
    const name = await renameGroup(group.id);
    await system.syncEngine.sync();

    expect(getGroupRow(system, group.id)?.name).toBe(name);
    expect(sortedIds(localExpenses(group.id))).toEqual(sortedIds(expenses));
  });

  it("shows an imported group at once, with all its expenses", async () => {
    const group = await createTestGroup(await createTestUser());
    const expenses = await createTestExpenses(group, 2);

    await importGroup(system, group.id);

    expect(getGroupRow(system, group.id)).toEqual(group);
    expect(sortedIds(localExpenses(group.id))).toEqual(sortedIds(expenses));
  });

  it("applies changes made in Supabase without a refresh", async () => {
    const group = await createTestGroup(user);

    await system.syncEngine.init();

    let applied = false;
    for (let attempt = 0; attempt < 20 && !applied; attempt++) {
      const name = await renameGroup(group.id);
      applied = await waitUntil(() => getGroupRow(system, group.id)?.name === name, 500);
    }

    expect(applied).toBe(true);
  });

  it("drops an edit made in a group left on another device", async () => {
    const group = await createTestGroup(user);
    const [expense] = await createTestExpenses(group);
    await system.syncEngine.sync();
    await admin.from("members").delete().eq("user_id", user.id).eq("group_id", group.id);

    await ExpensesRepository.updateExpense(system, expense.id, { ...expense, title: "Edited too late" });
    await waitForEmptyQueue();
    await system.syncEngine.sync();

    expect(localExpenses(group.id)).toEqual([]);
    const { data } = await admin.from("expenses").select("title").eq("id", expense.id).single();
    expect(data).toEqual({ title: expense.title });
  });

  it("drops a change that Supabase refuses", async () => {
    const otherGroup = await createTestGroup(await createTestUser());
    const expense = buildExpense(otherGroup);

    await ExpensesRepository.insertExpense(system, expense);
    await waitForEmptyQueue();

    expect(ExpensesRepository.getExpense(system, expense.id)).toBeNull();
    const { data: expenses } = await admin.from("expenses").select().eq("id", expense.id);
    expect(expenses).toEqual([]);
  });
});
