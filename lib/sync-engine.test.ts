import type { ExpenseRecord, GroupRecord } from "@/lib/db/schema";
import { syncStateTable, tables } from "@/lib/db/schema";
import { ExpensesRepository, encodeExpense } from "@/lib/expenses/repository";
import { encodeGroup, getGroupRow } from "@/lib/groups";
import { system } from "@/test/system-setup";
import {
  buildExpense,
  buildExpenseRecord,
  buildGroup,
  buildGroupRecord,
  createExpense,
  createGroup,
} from "@/test/factories";
import { testSession } from "@/test/session";
import { waitFor } from "@/test/test-utils";
import { generateId } from "@/lib/utils";
import { expect } from "@jest/globals";
import NetInfo from "@react-native-community/netinfo";
import type { NetInfoState } from "@react-native-community/netinfo";
import { MAX_ROWS } from "@/lib/supabase-connector";
import type { PulledChanges } from "@/lib/supabase-connector";
const buildOperationRecordFromEntity = (
  type: "insert" | "update",
  table: "groups" | "expenses",
  entity: GroupRecord | ExpenseRecord,
) => ({
  id: generateId(),
  operationType: type,
  entityTable: table,
  entityId: entity.id,
  changes: JSON.stringify(entity),
  createdAt: new Date().toISOString(),
});

const pulledChanges = (changes: Partial<PulledChanges> = {}) => ({
  data: { cursor: "1", systemIdentifier: "1", groups: [], expenses: [], ...changes },
  error: null,
});

const mockPull = (changes: Partial<PulledChanges> = {}, duringPull?: () => Promise<unknown>) =>
  jest.mocked(system.supabaseConnector.pullChanges).mockImplementationOnce(async () => {
    await duringPull?.();
    return pulledChanges(changes);
  });

const mockVisibleGroups = (...groupIds: string[]) =>
  jest.mocked(system.supabaseConnector.selectVisibleGroupIds).mockResolvedValueOnce({ data: groupIds, error: null });

const storeSyncState = (cursor = "1", systemIdentifier = "1") =>
  system.db.update(syncStateTable).set({ cursor, systemIdentifier }).run();

const clearCursor = () => system.db.update(syncStateTable).set({ cursor: null, systemIdentifier: null }).run();

const getSyncState = () => system.db.select().from(syncStateTable).get();

const localGroups = () => system.db.select().from(tables.groups).all();

const localExpenses = () => system.db.select().from(tables.expenses).all();

const sortById = <T extends { id: string }>(rows: T[]) => [...rows].sort((a, b) => a.id.localeCompare(b.id));

describe("init", () => {
  it("should pull data from supabase and insert it into the database", async () => {
    const remoteGroup = buildGroupRecord();
    mockPull({ groups: [remoteGroup] });
    mockVisibleGroups(remoteGroup.id);

    await system.syncEngine.init();

    expect(localGroups()).toEqual([remoteGroup]);
  });

  it("should start realtime even when the initial sync fails", async () => {
    const networkError = new Error("Network request failed");
    jest.mocked(system.supabaseConnector.pullChanges).mockRejectedValueOnce(networkError);
    (system.supabaseConnector.startRealtime as jest.Mock).mockClear();

    await expect(system.syncEngine.init()).rejects.toThrow(networkError);

    expect(system.supabaseConnector.startRealtime).toHaveBeenCalledTimes(1);
  });
});

describe("pull", () => {
  const networkError = { code: "", message: "TypeError: Network request failed" };

  it("notifies only the listeners of the tables it changed", async () => {
    const localGroup = createGroup(system);
    const groupsListener = jest.fn();
    const expensesListener = jest.fn();
    const unwatchGroups = system.syncEngine.watchTable(tables.groups, groupsListener);
    const unwatchExpenses = system.syncEngine.watchTable(tables.expenses, expensesListener);

    await system.syncEngine.sync();
    mockPull({ groups: [{ ...encodeGroup(localGroup), name: "Remote name" }] });
    await system.syncEngine.sync();

    expect(groupsListener).toHaveBeenCalledTimes(1);
    expect(expensesListener).not.toHaveBeenCalled();
    unwatchGroups();
    unwatchExpenses();
  });

  it("fills the database on the first pull and stores the cursor", async () => {
    clearCursor();
    const remoteGroup = buildGroup();
    const remoteExpense = buildExpenseRecord(remoteGroup);
    mockPull({ cursor: "42", systemIdentifier: "7", groups: [encodeGroup(remoteGroup)], expenses: [remoteExpense] });
    mockVisibleGroups(remoteGroup.id);

    await system.syncEngine.sync();

    expect(system.supabaseConnector.pullChanges).toHaveBeenCalledWith();
    expect(localGroups()).toEqual([encodeGroup(remoteGroup)]);
    expect(localExpenses()).toEqual([remoteExpense]);
    expect(getSyncState()).toEqual({ userId: testSession.user.id, cursor: "42", systemIdentifier: "7" });
  });

  it("pulls the changes since the stored cursor, a soft deleted expense with its deletedAt", async () => {
    const localGroup = createGroup(system);
    const localExpense = createExpense(system, localGroup);
    storeSyncState("41");
    const deletedExpense = { ...encodeExpense(localExpense), deletedAt: "2026-02-01T00:00:00.000Z" };
    mockPull({ cursor: "42", expenses: [deletedExpense] });
    mockVisibleGroups(localGroup.id);

    await system.syncEngine.sync();

    expect(system.supabaseConnector.pullChanges).toHaveBeenCalledWith("41");
    expect(localExpenses()).toEqual([deletedExpense]);
    expect(getSyncState()).toEqual({ userId: testSession.user.id, cursor: "42", systemIdentifier: "1" });
  });

  it("removes a group another member soft deleted, with its expenses", async () => {
    const localGroup = createGroup(system);
    createExpense(system, localGroup);
    storeSyncState();
    mockPull({ groups: [{ ...encodeGroup(localGroup), deletedAt: "2026-02-01T00:00:00.000Z" }] });
    mockVisibleGroups();

    await system.syncEngine.sync();

    expect(localGroups()).toEqual([]);
    expect(localExpenses()).toEqual([]);
  });

  it("removes a group left on another device, with its expenses", async () => {
    const leftGroup = createGroup(system);
    createExpense(system, leftGroup);
    const keptGroup = createGroup(system);
    const keptExpense = createExpense(system, keptGroup);
    storeSyncState();
    mockVisibleGroups(keptGroup.id);

    await system.syncEngine.sync();

    expect(localGroups()).toEqual([encodeGroup(keptGroup)]);
    expect(localExpenses()).toEqual([encodeExpense(keptExpense)]);
  });

  it("removes nothing when the visible groups reach MAX_ROWS, since the list may be truncated", async () => {
    const localGroup = createGroup(system);
    storeSyncState();
    mockVisibleGroups(...Array.from({ length: MAX_ROWS }, () => generateId()));

    await system.syncEngine.sync();

    expect(localGroups()).toEqual([encodeGroup(localGroup)]);
  });

  it("fetches a group joined on another device with all its expenses, even when its row changed", async () => {
    const localGroup = createGroup(system);
    storeSyncState();
    const joinedGroup = buildGroup({ name: "Current name" });
    const joinedExpenses = [buildExpenseRecord(joinedGroup), buildExpenseRecord(joinedGroup)];
    mockPull({ groups: [encodeGroup({ ...joinedGroup, name: "Previous name" })] });
    mockVisibleGroups(localGroup.id, joinedGroup.id);
    jest.mocked(system.supabaseConnector.selectGroupWithExpenses).mockResolvedValueOnce({
      data: { group: encodeGroup(joinedGroup), expenses: joinedExpenses },
      error: null,
    });

    await system.syncEngine.sync();

    expect(system.supabaseConnector.selectGroupWithExpenses).toHaveBeenCalledTimes(1);
    expect(system.supabaseConnector.selectGroupWithExpenses).toHaveBeenCalledWith(joinedGroup.id);
    expect(getGroupRow(system, joinedGroup.id)).toEqual(joinedGroup);
    expect(sortById(localExpenses())).toEqual(sortById(joinedExpenses));
  });

  it("keeps a group and an expense created during its network calls", async () => {
    const visibleGroup = createGroup(system);
    storeSyncState();
    const newGroup = buildGroup();
    const newExpense = buildExpense(newGroup);
    mockVisibleGroups(visibleGroup.id);
    mockPull({}, async () => {
      await system.syncEngine.insert(tables.groups, newGroup.id, encodeGroup(newGroup));
      await ExpensesRepository.insertExpense(system, newExpense);
    });

    await system.syncEngine.sync();

    expect(getGroupRow(system, newGroup.id)).toEqual(newGroup);
    expect(ExpensesRepository.getExpense(system, newExpense.id)).toEqual(newExpense);
    await system.syncEngine.sync();
  });

  it("keeps the changes made to a group and an expense during its network calls", async () => {
    const localGroup = createGroup(system);
    const localExpense = createExpense(system, localGroup);
    storeSyncState();
    mockVisibleGroups(localGroup.id);
    mockPull(
      {
        groups: [{ ...encodeGroup(localGroup), name: "Remote name" }],
        expenses: [{ ...encodeExpense(localExpense), title: "Remote title" }],
      },
      async () => {
        await system.syncEngine.update(tables.groups, localGroup.id, { name: "Local name" });
        await system.syncEngine.update(tables.expenses, localExpense.id, { title: "Local title" });
      },
    );

    await system.syncEngine.sync();

    expect(getGroupRow(system, localGroup.id)!.name).toBe("Local name");
    expect(ExpensesRepository.getExpense(system, localExpense.id)!.title).toBe("Local title");
    await system.syncEngine.sync();
  });

  it("applies every queued partial update to the pulled rows", async () => {
    const remoteGroup = buildGroupRecord({ name: "remote group name", deletedAt: undefined });
    mockVisibleGroups(remoteGroup.id);
    mockPull({ groups: [remoteGroup] }, async () => {
      system.db
        .insert(tables.syncQueue)
        .values([
          {
            id: generateId(),
            operationType: "update",
            entityTable: "groups",
            entityId: remoteGroup.id,
            changes: JSON.stringify({ name: "local group name" }),
            createdAt: "2026-01-01T00:00:00.000Z",
          },
          {
            id: generateId(),
            operationType: "update",
            entityTable: "groups",
            entityId: remoteGroup.id,
            changes: JSON.stringify({ deletedAt: "2026-01-02T00:00:00.000Z" }),
            createdAt: "2026-01-02T00:00:00.000Z",
          },
        ])
        .run();
    });

    await system.syncEngine.sync();

    const [localGroup] = localGroups();
    expect(localGroup.name).toBe("local group name");
    expect(localGroup.deletedAt).toBe("2026-01-02T00:00:00.000Z");
  });

  it("starts over from an empty database when the Supabase database changed, keeping sync_queue", async () => {
    const staleGroup = createGroup(system);
    createExpense(system, staleGroup);
    storeSyncState("41", "previous database");
    const remoteGroup = buildGroupRecord({ name: "Remote name" });
    mockVisibleGroups(staleGroup.id, remoteGroup.id);
    mockPull({ cursor: "5", systemIdentifier: "new database" });
    mockPull({ cursor: "6", systemIdentifier: "new database", groups: [remoteGroup] }, () =>
      system.syncEngine.update(tables.groups, remoteGroup.id, { name: "Local name" }),
    );

    await system.syncEngine.sync();

    expect(jest.mocked(system.supabaseConnector.pullChanges).mock.calls).toEqual([["41"], []]);
    expect(system.supabaseConnector.selectGroupWithExpenses).not.toHaveBeenCalled();
    expect(localGroups()).toEqual([{ ...remoteGroup, name: "Local name" }]);
    expect(localExpenses()).toEqual([]);
    expect(getSyncState()).toEqual({ userId: testSession.user.id, cursor: "6", systemIdentifier: "new database" });
  });

  it.each(["pullChanges", "selectVisibleGroupIds", "selectGroupWithExpenses"] as const)(
    "changes neither the database nor the cursor when %s fails",
    async (failingCall) => {
      const localGroup = createGroup(system);
      storeSyncState("41");
      const joinedGroup = buildGroupRecord();
      const failure = { data: null, error: networkError } as never;
      jest
        .mocked(system.supabaseConnector.pullChanges)
        .mockResolvedValueOnce(
          failingCall === "pullChanges"
            ? failure
            : pulledChanges({ cursor: "42", groups: [{ ...encodeGroup(localGroup), name: "Remote name" }] }),
        );
      jest
        .mocked(system.supabaseConnector.selectVisibleGroupIds)
        .mockResolvedValueOnce(
          failingCall === "selectVisibleGroupIds" ? failure : { data: [joinedGroup.id], error: null },
        );
      if (failingCall === "selectGroupWithExpenses") {
        jest.mocked(system.supabaseConnector.selectGroupWithExpenses).mockResolvedValueOnce(failure);
      }

      await expect(system.syncEngine.sync()).rejects.toEqual(networkError);

      expect(localGroups()).toEqual([encodeGroup(localGroup)]);
      expect(getSyncState()).toEqual({ userId: testSession.user.id, cursor: "41", systemIdentifier: "1" });
    },
  );

  it("pulls from the cursor of the sync before, even when requested during it", async () => {
    let releaseFirstPull!: () => void;
    jest
      .mocked(system.supabaseConnector.pullChanges)
      .mockImplementationOnce(
        () => new Promise((resolve) => (releaseFirstPull = () => resolve(pulledChanges({ cursor: "10" })))),
      );
    mockPull({ cursor: "20" });

    const firstSync = system.syncEngine.sync();
    await waitFor(() => expect(system.supabaseConnector.pullChanges).toHaveBeenCalledTimes(1));
    const secondSync = system.syncEngine.sync();
    releaseFirstPull();
    await Promise.all([firstSync, secondSync]);

    expect(jest.mocked(system.supabaseConnector.pullChanges).mock.calls).toEqual([["1"], ["10"]]);
    expect(getSyncState()).toEqual({ userId: testSession.user.id, cursor: "20", systemIdentifier: "1" });
  });
});

describe("session", () => {
  const signInAs = (userId: string) => {
    jest.mocked(system.supabaseConnector.setSession).mockResolvedValueOnce({
      data: { user: { ...testSession.user, id: userId }, session: null },
      error: null,
    } as never);

    return system.setSession({ access_token: "access-token", refresh_token: "refresh-token" });
  };

  const queueLocalGroup = () => {
    const localGroup = createGroup(system);
    createExpense(system, localGroup);
    system.db
      .insert(tables.syncQueue)
      .values(buildOperationRecordFromEntity("update", "groups", encodeGroup(localGroup)))
      .run();
  };

  it("clears the data and the queue of the previous user when another one signs in, then pulls every row", async () => {
    queueLocalGroup();
    storeSyncState("41");

    await signInAs("other-user");

    expect(system.supabaseConnector.update).not.toHaveBeenCalled();
    expect(localGroups()).toEqual([]);
    expect(localExpenses()).toEqual([]);
    expect(system.db.select().from(tables.syncQueue).all()).toEqual([]);
    expect(system.supabaseConnector.pullChanges).toHaveBeenCalledWith();
    expect(getSyncState()).toEqual({ userId: "other-user", cursor: "1", systemIdentifier: "1" });
  });

  it("keeps the local data when the same user signs in again", async () => {
    queueLocalGroup();

    await signInAs(testSession.user.id);

    expect(localGroups()).toHaveLength(1);
    expect(system.supabaseConnector.update).toHaveBeenCalledTimes(1);
  });

  it("signs in again when a pending update fails but the pull succeeds", async () => {
    queueLocalGroup();
    jest.mocked(system.supabaseConnector.update).mockRejectedValueOnce(new Error("Push failed"));

    const response = await signInAs(testSession.user.id);

    expect(response.error).toBeNull();
    expect(system.supabaseConnector.pullChanges).toHaveBeenCalled();
    expect(system.syncEngine.hasLocalOperations()).toBe(true);
  });

  it("keeps the changes made after signing in, even when the first sync failed", async () => {
    queueLocalGroup();
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({ isInternetReachable: false } as NetInfoState);

    await expect(signInAs("other-user")).rejects.toThrow("The network is unreachable");
    expect(localGroups()).toEqual([]);

    queueLocalGroup();
    await system.syncEngine.sync();

    expect(system.supabaseConnector.update).toHaveBeenCalledTimes(1);
  });

  it("doesn't call Supabase without a session", async () => {
    queueLocalGroup();
    storeSyncState("41");
    jest.mocked(system.supabaseConnector.getSession).mockResolvedValueOnce({ data: { session: null }, error: null });

    await system.syncEngine.sync();

    expect(system.supabaseConnector.update).not.toHaveBeenCalled();
    expect(system.supabaseConnector.pullChanges).not.toHaveBeenCalled();
    expect(localGroups()).toHaveLength(1);
    expect(getSyncState()).toEqual({ userId: testSession.user.id, cursor: "41", systemIdentifier: "1" });
  });
});

describe("push", () => {
  it("should handle inserting and updating the same entity", async () => {
    // Setup
    const initialGroup = buildGroupRecord({ name: "initial group name" });
    await system.db.insert(tables.syncQueue).values(buildOperationRecordFromEntity("insert", "groups", initialGroup));

    const updatedGroup = { ...initialGroup, name: "updated group name" };
    await system.db.insert(tables.syncQueue).values(buildOperationRecordFromEntity("update", "groups", updatedGroup));

    // Act
    await system.syncEngine.sync();

    // Assert
    expect(system.supabaseConnector.insert).toHaveBeenCalledWith("groups", initialGroup);
    expect(system.supabaseConnector.update).toHaveBeenCalledWith("groups", initialGroup.id, updatedGroup);
  });

  it("pulls even when Supabase refuses an operation, then fails with its error", async () => {
    const queuedGroup = buildGroupRecord();
    system.db
      .insert(tables.syncQueue)
      .values(buildOperationRecordFromEntity("insert", "groups", queuedGroup))
      .run();
    const pushError = { code: "PGRST204", message: "Could not find the 'kind' column of 'groups'" };
    jest.mocked(system.supabaseConnector.insert).mockResolvedValueOnce({ error: pushError } as never);
    const remoteGroup = buildGroupRecord();
    mockPull({ groups: [remoteGroup] });
    mockVisibleGroups(remoteGroup.id);

    await expect(system.syncEngine.sync()).rejects.toEqual(pushError);

    expect(system.db.select().from(tables.groups).all()).toEqual([remoteGroup]);
    expect(system.db.select().from(tables.syncQueue).all()).toHaveLength(1);
  });
});

describe("sync requests", () => {
  const queueOperation = (type: "insert" | "update", group = buildGroupRecord()) => {
    system.db
      .insert(tables.syncQueue)
      .values(buildOperationRecordFromEntity(type, "groups", group))
      .run();
    return group;
  };

  const blockNextInsert = () => {
    let release!: () => void;
    jest
      .mocked(system.supabaseConnector.insert)
      .mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve({ error: null }))) as never);

    return async () => {
      await waitFor(() => expect(system.supabaseConnector.insert).toHaveBeenCalled());
      release();
    };
  };

  const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("runs a sync requested during a sync after it", async () => {
    queueOperation("insert");
    const releaseInsert = blockNextInsert();
    const firstSync = system.syncEngine.sync();
    await waitFor(() => expect(system.supabaseConnector.insert).toHaveBeenCalledTimes(1));

    const secondGroup = queueOperation("update");
    const secondSync = system.syncEngine.sync();
    await releaseInsert();
    await secondSync;

    expect(system.supabaseConnector.update).toHaveBeenCalledWith("groups", secondGroup.id, secondGroup);
    expect(system.db.select().from(tables.syncQueue).all()).toEqual([]);
    await firstSync;
  });

  it("runs one sync at a time", async () => {
    const group = queueOperation("insert");
    const releaseInsert = blockNextInsert();

    const syncs = [system.syncEngine.sync(), system.syncEngine.sync()];
    await flushPromises();

    expect(system.supabaseConnector.insert).toHaveBeenCalledTimes(1);
    await releaseInsert();
    await Promise.all(syncs);
    expect(system.supabaseConnector.insert).toHaveBeenCalledTimes(1);
    expect(system.supabaseConnector.insert).toHaveBeenCalledWith("groups", group);
  });

  it("serves the requests made during a sync with one sync after it, and gives each its outcome", async () => {
    queueOperation("insert");
    const releaseInsert = blockNextInsert();
    const runningSync = system.syncEngine.sync();

    const queuedSyncs = [system.syncEngine.sync(), system.syncEngine.sync()];
    const pullError = { code: "", message: "Network request failed" };
    jest
      .mocked(system.supabaseConnector.pullChanges)
      .mockResolvedValueOnce(pulledChanges())
      .mockResolvedValueOnce({ data: null, error: pullError } as never);
    await releaseInsert();

    await expect(runningSync).resolves.toBeUndefined();
    await expect(queuedSyncs[0]).rejects.toEqual(pullError);
    await expect(queuedSyncs[1]).rejects.toEqual(pullError);
    expect(system.supabaseConnector.pullChanges).toHaveBeenCalledTimes(2);
  });

  it("only rejects the strict caller when a shared sync fails to push", async () => {
    const pushError = new Error("Push failed");
    mockPull({}, async () => {
      queueOperation("update");
    });
    jest.mocked(system.supabaseConnector.update).mockRejectedValueOnce(pushError);

    const first = system.syncEngine.sync();
    const pull = system.syncEngine.syncForPull();
    const strict = system.syncEngine.sync();

    await Promise.all([first, expect(pull).resolves.toBeUndefined(), expect(strict).rejects.toBe(pushError)]);
    expect(system.supabaseConnector.pullChanges).toHaveBeenCalledTimes(2);
    expect(system.syncEngine.hasLocalOperations()).toBe(true);
  });

  it("propagates the pull error even when the push also fails", async () => {
    queueOperation("update");
    const pullError = new Error("Pull failed");
    jest.mocked(system.supabaseConnector.update).mockRejectedValueOnce(new Error("Push failed"));
    jest.mocked(system.supabaseConnector.pullChanges).mockRejectedValueOnce(pullError);

    await expect(system.syncEngine.syncForPull()).rejects.toBe(pullError);
  });

  it("doesn't call Supabase when offline", async () => {
    queueOperation("insert");
    jest.mocked(NetInfo.fetch).mockResolvedValueOnce({ isInternetReachable: false } as NetInfoState);

    await expect(system.syncEngine.sync()).rejects.toThrow("The network is unreachable");

    expect(system.supabaseConnector.insert).not.toHaveBeenCalled();
    expect(system.db.select().from(tables.syncQueue).all()).toHaveLength(1);
  });
});

describe("rollback", () => {
  const refusal = { error: { code: "42501", message: "new row violates row-level security policy" } };

  const queueRefusedOperation = (type: "insert" | "update", localGroup: GroupRecord) => {
    system.db.insert(tables.groups).values(localGroup).run();
    system.db
      .insert(tables.syncQueue)
      .values(buildOperationRecordFromEntity(type, "groups", localGroup))
      .run();
    jest.mocked(system.supabaseConnector[type]).mockResolvedValueOnce(refusal as never);
  };

  it("deletes the local row when Supabase doesn't have it", async () => {
    queueRefusedOperation("insert", buildGroupRecord());

    await system.syncEngine.sync();

    expect(system.db.select().from(tables.groups).all()).toEqual([]);
    expect(system.db.select().from(tables.syncQueue).all()).toEqual([]);
  });

  it("restores the Supabase row", async () => {
    const remoteGroup = buildGroupRecord({ name: "Remote name" });
    queueRefusedOperation("update", { ...remoteGroup, name: "Local name" });
    jest
      .mocked(system.supabaseConnector.selectSingle)
      .mockResolvedValueOnce({ data: remoteGroup, error: null } as never);

    await system.syncEngine.sync();

    expect(system.db.select().from(tables.groups).all()).toEqual([remoteGroup]);
    expect(system.db.select().from(tables.syncQueue).all()).toEqual([]);
  });

  it("keeps the local row and its operation when Supabase can't be read", async () => {
    const localGroup = buildGroupRecord();
    queueRefusedOperation("insert", localGroup);
    const networkError = { code: "", message: "TypeError: Network request failed" };
    jest
      .mocked(system.supabaseConnector.selectSingle)
      .mockResolvedValueOnce({ data: null, error: networkError } as never);

    await expect(system.syncEngine.sync()).rejects.toEqual(networkError);

    expect(system.db.select().from(tables.groups).all()).toEqual([localGroup]);
    expect(system.db.select().from(tables.syncQueue).all()).toHaveLength(1);
  });
});

describe("realtime", () => {
  const emitChange = () => {
    const [[onChange]] = jest.mocked(system.supabaseConnector.startRealtime).mock.calls;
    onChange({
      eventType: "INSERT",
      table: "expenses",
      schema: "public",
      new: buildExpenseRecord(buildGroup()),
      old: {},
      commit_timestamp: new Date().toISOString(),
      errors: [],
    });
  };

  it("syncs on an event instead of applying the received row", async () => {
    await system.syncEngine.init();
    const localGroup = createGroup(system, { name: "Before" });
    mockVisibleGroups(localGroup.id);
    mockPull({ groups: [{ ...encodeGroup(localGroup), name: "Pulled name" }] });

    emitChange();
    await waitFor(() => expect(getGroupRow(system, localGroup.id)!.name).toBe("Pulled name"));
    expect(system.supabaseConnector.pullChanges).toHaveBeenLastCalledWith("1");
  });

  it("serves the events received during a sync with one sync after it", async () => {
    await system.syncEngine.init();
    emitChange();
    emitChange();
    emitChange();
    await system.syncEngine.sync();

    expect(system.supabaseConnector.pullChanges).toHaveBeenCalledTimes(3);
    expect(localExpenses()).toEqual([]);
  });
});
