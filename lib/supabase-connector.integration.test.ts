import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getMe, setMe } from "@/lib/groups";
import type { Group } from "@/lib/groups";
import { admin, createTestUser } from "@/test/integration/supabase";
import type { TestUser } from "@/test/integration/supabase";
import { createTestExpenses, createTestGroup, renameGroup, runSql, signIn, waitUntil } from "@/test/integration/utils";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import type { Row } from "@/lib/operation";
import { MAX_ROWS } from "@/lib/supabase-connector";
import type { SupabaseConnector } from "@/lib/supabase-connector";
import { System } from "@/lib/system";
import { buildGroupRecord, createGroup } from "@/test/factories";
import { createDatabase } from "@/test/test-utils";

jest.unmock("@/lib/supabase-connector");

type RealtimeEvent = RealtimePostgresChangesPayload<Row>;

const eventId = (event: RealtimeEvent) => (event.eventType === "DELETE" ? event.old.id : event.new.id);

const recordRealtimeEvents = (connector: SupabaseConnector) => {
  const events: RealtimeEvent[] = [];
  connector.startRealtime(
    (event) => events.push(event),
    () => {},
  );
  return events;
};

const waitForEvent = async (events: RealtimeEvent[], entityId: string, operationType: RealtimeEvent["eventType"]) => {
  const isExpected = (event: RealtimeEvent) => eventId(event) === entityId && event.eventType === operationType;

  if (!(await waitUntil(() => events.some(isExpected), 5000))) {
    throw new Error(`No realtime ${operationType} received for ${entityId}`);
  }

  return events.find(isExpected)!;
};

const waitForChannels = async (events: RealtimeEvent[], groupId: string) => {
  for (let attempt = 0; attempt < 20; attempt++) {
    await renameGroup(groupId);

    if (await waitUntil(() => events.some((event) => eventId(event) === groupId), 500)) {
      events.length = 0;
      return;
    }
  }

  throw new Error(`Realtime channels never delivered changes to group ${groupId}`);
};

const sortedIds = (rows: { id: string }[]) => rows.map(({ id }) => id).sort();

const writtenBefore = (rows: Row[], cursor: string) =>
  rows.filter(({ syncTxid }) => BigInt(syncTxid as string) < BigInt(cursor));

const renameExpenseSlowly = (expenseId: string, title: string, holdSeconds: number) =>
  runSql(
    `BEGIN; UPDATE public.expenses SET title = '${title}' WHERE id = '${expenseId}'; SELECT pg_sleep(${holdSeconds}); COMMIT;`,
  );

const waitForOpenTransaction = async (expenseId: string) => {
  for (let attempt = 0; attempt < 50; attempt++) {
    const running = await runSql(
      `SELECT 1 FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND backend_xid IS NOT NULL AND query LIKE '%${expenseId}%'`,
    );
    if (running.length > 0) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error(`No open transaction writes expense ${expenseId}`);
};

describe("SupabaseConnector", () => {
  let system: System;
  let user: TestUser;
  let otherUser: TestUser;
  let group: Group;
  let otherGroup: Group;
  let connector: SupabaseConnector;

  beforeEach(async () => {
    system = new System(createDatabase());
    connector = system.supabaseConnector;
    [user, otherUser] = await Promise.all([createTestUser(), createTestUser()]);
    [group, otherGroup] = await Promise.all([createTestGroup(user), createTestGroup(otherUser)]);
  });

  afterEach(() => system.dispose());

  const signInUser = async () => {
    const { error } = await connector.setSession(await signIn(user));
    expect(error).toBeNull();
  };

  describe("pullChanges", () => {
    beforeEach(signInUser);

    it("returns every row of the user's groups without a cursor", async () => {
      const expenses = await createTestExpenses(group, 2);
      await createTestExpenses(otherGroup);

      const { data, error } = await connector.pullChanges();

      expect(error).toBeNull();
      expect(sortedIds(data!.groups)).toEqual([group.id]);
      expect(sortedIds(data!.expenses)).toEqual(sortedIds(expenses));
    });

    it("returns the identifier of the database", async () => {
      const { data: first } = await connector.pullChanges();
      const { data: second } = await connector.pullChanges(first!.cursor);

      expect(first!.systemIdentifier).toMatch(/^\d+$/);
      expect(second!.systemIdentifier).toBe(first!.systemIdentifier);
    });

    it("only returns the rows written since the cursor", async () => {
      await createTestExpenses(group);
      const { data: first } = await connector.pullChanges();

      const name = await renameGroup(group.id);
      const [expense] = await createTestExpenses(group);
      const { data: second } = await connector.pullChanges(first!.cursor);

      expect(second!.groups).toEqual([expect.objectContaining({ id: group.id, name })]);
      expect(sortedIds(second!.expenses)).toContain(expense.id);
      expect(writtenBefore(second!.expenses, first!.cursor)).toEqual([]);
    });

    it("ignores the syncTxid sent by a client", async () => {
      const { data: first } = await connector.pullChanges();

      const { error } = await admin.from("groups").update({ name: "Renamed", syncTxid: "1" }).eq("id", group.id);
      const { data: second } = await connector.pullChanges(first!.cursor);

      expect(error).toBeNull();
      expect(sortedIds(second!.groups)).toEqual([group.id]);
    });

    it("returns the rows of a transaction still running during the previous pull", async () => {
      const [slowExpense] = await createTestExpenses(group);
      const { data: first } = await connector.pullChanges();

      const slowTransaction = renameExpenseSlowly(slowExpense.id, "Slow", 1.5);
      await waitForOpenTransaction(slowExpense.id);
      const [fastExpense] = await createTestExpenses(group);
      const { data: second } = await connector.pullChanges(first!.cursor);
      await slowTransaction;
      const { data: third } = await connector.pullChanges(second!.cursor);

      expect(sortedIds(second!.expenses)).toContain(fastExpense.id);
      expect(second!.expenses).not.toContainEqual(expect.objectContaining({ title: "Slow" }));
      expect(third!.expenses).toContainEqual(expect.objectContaining({ id: slowExpense.id, title: "Slow" }));
    });
  });

  describe("selectVisibleGroupIds", () => {
    beforeEach(signInUser);

    it("returns the ids of the user's groups that aren't deleted", async () => {
      await createTestGroup(user, { deletedAt: new Date() });

      const { data, error } = await connector.selectVisibleGroupIds();

      expect(error).toBeNull();
      expect(data).toEqual([group.id]);
    });
  });

  describe("selectGroupWithExpenses", () => {
    beforeEach(signInUser);

    it("returns the group with all its expenses, past max_rows", async () => {
      const expenses = await createTestExpenses(group, MAX_ROWS + 1);
      await createTestExpenses(await createTestGroup(user));

      const { data, error } = await connector.selectGroupWithExpenses(group.id);

      expect(error).toBeNull();
      expect(data!.group).toMatchObject({ id: group.id, name: group.name });
      expect(sortedIds(data!.expenses)).toEqual(sortedIds(expenses));
    });

    it("returns nothing for a group the user can't see", async () => {
      await createTestExpenses(otherGroup);

      const { data, error } = await connector.selectGroupWithExpenses(otherGroup.id);

      expect(error).toBeNull();
      expect(data).toEqual({ group: null, expenses: [] });
    });
  });

  describe("writes", () => {
    beforeEach(signInUser);

    it("creates and updates a group", async () => {
      const record = buildGroupRecord({ name: "Created" });
      const { id } = record;

      expect((await connector.insert("groups", record)).error).toBeNull();
      expect((await connector.selectSingle("groups", id)).data).toMatchObject({ name: "Created", createdBy: user.id });

      expect((await connector.update("groups", id, { name: "Updated" })).error).toBeNull();
      expect((await connector.selectSingle("groups", id)).data).toMatchObject({ name: "Updated" });
    });

    it("leaves a group, which hides it from the user", async () => {
      const { error } = await connector.leaveGroup(group.id);

      expect(error).toBeNull();
      expect((await connector.selectSingle("groups", group.id)).data).toBeNull();
      const { data: memberships } = await admin.from("members").select().eq("group_id", group.id);
      expect(memberships).toEqual([]);
    });
  });

  describe("deleteAccount", () => {
    it("fails without a session", async () => {
      await expect(connector.deleteAccount()).rejects.toMatchObject({ code: "42501" });
    });

    it("deletes the user and the groups nobody else joined, then signs out", async () => {
      await signInUser();
      await admin.from("members").insert({ user_id: user.id, group_id: otherGroup.id });

      await connector.deleteAccount();

      const { data: remainingUser } = await admin.auth.admin.getUserById(user.id);
      const { data: groups } = await admin.from("groups").select("id").in("id", [group.id, otherGroup.id]);
      const { data: members } = await admin.from("members").select("user_id").eq("group_id", otherGroup.id);
      expect(remainingUser.user).toBeNull();
      expect(groups).toEqual([{ id: otherGroup.id }]);
      expect(members).toEqual([{ user_id: otherUser.id }]);
      expect(connector.hasLocalSession()).toBe(false);
    });
  });

  describe("realtime", () => {
    it("receives changes once the user signs in after startup", async () => {
      const events = recordRealtimeEvents(connector);

      await signInUser();

      await waitForChannels(events, group.id);
    });

    it("receives every change made once it reports the subscription", async () => {
      const events: RealtimeEvent[] = [];
      const onSubscribed = jest.fn();
      connector.startRealtime((event) => events.push(event), onSubscribed);
      await signInUser();
      expect(await waitUntil(() => onSubscribed.mock.calls.length === 2, 10000)).toBe(true);

      await renameGroup(group.id);

      await waitForEvent(events, group.id, "UPDATE");
    });

    describe("with a session persisted before startup", () => {
      let events: RealtimeEvent[];
      const receivedIds = () => events.map(eventId);

      beforeEach(async () => {
        await signInUser();
        await system.dispose();
        system = new System(system.db);
        connector = system.supabaseConnector;
        events = recordRealtimeEvents(connector);
        await waitForChannels(events, group.id);
      });

      it("receives changes to the user's groups and expenses", async () => {
        await renameGroup(group.id);
        const [expense] = await createTestExpenses(group);
        await admin.from("expenses").update({ title: "Updated title" }).eq("id", expense.id);

        expect(await waitForEvent(events, group.id, "UPDATE")).toMatchObject({ table: "groups" });
        expect(await waitForEvent(events, expense.id, "INSERT")).toMatchObject({ table: "expenses" });
        expect(await waitForEvent(events, expense.id, "UPDATE")).toMatchObject({
          new: expect.objectContaining({ title: "Updated title" }),
        });
      });

      it("doesn't receive changes to other users' groups", async () => {
        await renameGroup(otherGroup.id);
        await renameGroup(group.id);
        await waitForEvent(events, group.id, "UPDATE");

        expect(receivedIds()).not.toContain(otherGroup.id);
      });

      it("follows the signed-in user when the session changes", async () => {
        await connector.setSession(await signIn(otherUser));
        await waitForChannels(events, otherGroup.id);

        await renameGroup(group.id);
        await renameGroup(otherGroup.id);
        await waitForEvent(events, otherGroup.id, "UPDATE");

        expect(receivedIds()).not.toContain(group.id);
      });

      it("receives deletes of other users' groups", async () => {
        await admin.from("groups").delete().eq("id", otherGroup.id);

        await waitForEvent(events, otherGroup.id, "DELETE");
      });

      it("stops receiving changes once stopped", async () => {
        await connector.stopRealtime();
        await renameGroup(group.id);

        expect(await waitUntil(() => events.length > 0, 1000)).toBe(false);
      });
    });
  });
});

it("restores the session and selected group member after reopening SQLite", async () => {
  const user = await createTestUser();
  const directory = mkdtempSync(join(tmpdir(), "splitzy-"));
  const filename = join(directory, "sqlite.db");
  let db = createDatabase(filename);
  let system = new System(db);
  try {
    expect(system.supabaseConnector.hasLocalSession()).toBe(false);
    const group = createGroup(system, {}, { me: "Alice" });
    setMe(system, group.id, "Bob");
    const { error } = await system.supabaseConnector.setSession(await signIn(user));
    expect(error).toBeNull();

    await system.dispose();
    db.$client.close();
    db = createDatabase(filename);
    system = new System(db);

    expect(system.supabaseConnector.hasLocalSession()).toBe(true);
    expect((await system.supabaseConnector.getSession()).data.session?.user.id).toBe(user.id);
    expect(getMe(system, group.id)).toBe("Bob");
  } finally {
    await system.dispose();
    db.$client.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
