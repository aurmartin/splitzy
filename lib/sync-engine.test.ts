import type { ExpenseRecord, GroupRecord } from "@/lib/db/schema";
import { tables } from "@/lib/db/schema";
import { system } from "@/test/system-setup";
import { buildExpenseRecord, buildGroup, buildGroupRecord } from "@/test/factories";
import { waitFor } from "@/test/test-utils";
import { generateId } from "@/lib/utils";
import { expect } from "@jest/globals";
import type { RealtimePostgresChangesPayload } from "@/lib/supabase-connector";
import type { Row } from "@/lib/operation";

const group = buildGroup();

const buildOperationRecordFromEntity = (
  type: "insert" | "update" | "delete",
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

const buildRealtimeMessage = (
  eventType: "INSERT" | "UPDATE" | "DELETE",
  table: "groups" | "expenses",
  entity: GroupRecord | ExpenseRecord,
): RealtimePostgresChangesPayload<Row> => ({
  eventType,
  new: entity,
  old: eventType === "DELETE" ? entity : {},
  schema: "public",
  table,
  commit_timestamp: new Date().toISOString(),
  errors: [],
});

describe("init", () => {
  it("should pull data from supabase and insert it into the database", async () => {
    // Setup
    const remoteGroup = buildGroupRecord();

    (system.supabaseConnector.selectAll as jest.Mock).mockResolvedValueOnce({
      data: [remoteGroup],
      error: null,
    });

    // Act
    await system.syncEngine.init();

    // Assert
    const afterGroups = system.db.select().from(tables.groups).all();

    expect(afterGroups.length).toBe(1);
    expect(afterGroups[0].id).toBe(remoteGroup.id);
    expect(afterGroups[0].name).toBe(remoteGroup.name);
    expect(afterGroups[0].currency).toBe(remoteGroup.currency);
    expect(afterGroups[0].members).toBe(remoteGroup.members);
    expect(afterGroups[0].createdAt).toBe(remoteGroup.createdAt);
    expect(afterGroups[0].updatedAt).toBe(remoteGroup.updatedAt);
    expect(afterGroups[0].deletedAt).toBe(remoteGroup.deletedAt);
  });

  it("should start realtime even when the initial sync fails", async () => {
    const networkError = new Error("Network request failed");
    (system.supabaseConnector.selectAll as jest.Mock).mockRejectedValueOnce(networkError);
    (system.supabaseConnector.startRealtime as jest.Mock).mockClear();

    await expect(system.syncEngine.init()).rejects.toThrow(networkError);

    expect(system.supabaseConnector.startRealtime).toHaveBeenCalledTimes(1);
  });
});

describe("syncTableFromRemote", () => {
  it("should insert remote entities that don't exist locally", async () => {
    // Setup
    const remoteGroup = buildGroupRecord();

    // Mock selectAll to return the remoteGroup
    (system.supabaseConnector.selectAll as jest.Mock).mockResolvedValueOnce({
      data: [remoteGroup],
      error: null,
    });

    // Act
    await system.syncEngine.syncTableFromRemote(tables.groups);

    // Assert
    const afterGroups = system.db.select().from(tables.groups).all();

    expect(afterGroups.length).toBe(1);
    expect(afterGroups[0].id).toBe(remoteGroup.id);
  });

  it("should update remote entities that exist locally", async () => {
    // Setup
    const remoteGroup = buildGroupRecord({ name: "remote group name" });
    const localGroup = { ...remoteGroup, name: "local group name" };

    // Mock selectAll to return the remoteGroup
    (system.supabaseConnector.selectAll as jest.Mock).mockResolvedValueOnce({
      data: [remoteGroup],
      error: null,
    });

    await system.db.insert(tables.groups).values(localGroup);

    // Assert setup
    const beforeGroups = system.db.select().from(tables.groups).all();
    expect(beforeGroups.length).toBe(1);
    expect(beforeGroups[0].name).toBe(localGroup.name);

    // Act
    await system.syncEngine.syncTableFromRemote(tables.groups);

    // Assert
    const afterGroups = system.db.select().from(tables.groups).all();
    expect(afterGroups.length).toBe(1);
    expect(afterGroups[0].id).toBe(remoteGroup.id);
    expect(afterGroups[0].name).toBe(remoteGroup.name);
  });

  it("should delete local entities that don't exist remotely", async () => {
    // Setup
    const localGroup = buildGroupRecord();

    // Mock selectAll to return an empty array
    (system.supabaseConnector.selectAll as jest.Mock).mockResolvedValueOnce({
      data: [],
      error: null,
    });

    await system.db.insert(tables.groups).values(localGroup);

    // Assert setup
    const beforeGroups = system.db.select().from(tables.groups).all();
    expect(beforeGroups.length).toBe(1);
    expect(beforeGroups[0].id).toBe(localGroup.id);

    // Act
    await system.syncEngine.syncTableFromRemote(tables.groups);

    // Assert
    const afterGroups = system.db.select().from(tables.groups).all();
    expect(afterGroups.length).toBe(0);
  });

  it("should merge local update operations with remote entities", async () => {
    // Setup
    const remoteGroup = buildGroupRecord({ name: "remote group name" });
    const localGroup = { ...remoteGroup, name: "local group name" };

    // Mock selectAll to return the remoteGroup
    (system.supabaseConnector.selectAll as jest.Mock).mockResolvedValueOnce({
      data: [remoteGroup],
      error: null,
    });

    await system.db.insert(tables.groups).values(localGroup);

    // Assert setup
    const beforeGroups = system.db.select().from(tables.groups).all();
    expect(beforeGroups.length).toBe(1);
    expect(beforeGroups[0].name).toBe(localGroup.name);

    // Act
    await system.db.insert(tables.syncQueue).values({
      id: generateId(),
      operationType: "update",
      entityTable: "groups",
      entityId: remoteGroup.id,
      changes: JSON.stringify({ name: "local group name" }),
      createdAt: new Date().toISOString(),
    });

    await system.syncEngine.syncTableFromRemote(tables.groups);

    // Assert
    const afterGroups = system.db.select().from(tables.groups).all();
    expect(afterGroups.length).toBe(1);
    expect(afterGroups[0].id).toBe(remoteGroup.id);
    expect(afterGroups[0].name).toBe(localGroup.name);
  });

  it("should merge every queued partial update with remote entities", async () => {
    const remoteGroup = buildGroupRecord({ name: "remote group name", deletedAt: undefined });

    (system.supabaseConnector.selectAll as jest.Mock).mockResolvedValueOnce({
      data: [remoteGroup],
      error: null,
    });

    await system.db.insert(tables.syncQueue).values([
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
    ]);

    await system.syncEngine.syncTableFromRemote(tables.groups);

    const afterGroups = system.db.select().from(tables.groups).all();
    expect(afterGroups.length).toBe(1);
    expect(afterGroups[0].name).toBe("local group name");
    expect(afterGroups[0].deletedAt).toBe("2026-01-02T00:00:00.000Z");
  });

  it("should merge local delete operations with remote entities", async () => {
    // Setup
    const remoteGroup = buildGroupRecord();

    // Mock selectAll to return an empty array
    (system.supabaseConnector.selectAll as jest.Mock).mockResolvedValueOnce({
      data: [],
      error: null,
    });

    // Act
    await system.db.insert(tables.syncQueue).values({
      id: generateId(),
      operationType: "delete",
      entityTable: "groups",
      entityId: remoteGroup.id,
      createdAt: new Date().toISOString(),
    });

    await system.syncEngine.syncTableFromRemote(tables.groups);

    // Assert
    const afterGroups = system.db.select().from(tables.groups).all();
    expect(afterGroups.length).toBe(0);
  });
});

describe("processLocalOperations", () => {
  it("should handle inserting and updating the same entity", async () => {
    // Setup
    const initialGroup = buildGroupRecord({ name: "initial group name" });
    await system.db.insert(tables.syncQueue).values(buildOperationRecordFromEntity("insert", "groups", initialGroup));

    const updatedGroup = { ...initialGroup, name: "updated group name" };
    await system.db.insert(tables.syncQueue).values(buildOperationRecordFromEntity("update", "groups", updatedGroup));

    // Act
    await system.syncEngine.processLocalOperations();

    // Assert
    expect(system.supabaseConnector.insert).toHaveBeenCalledWith("groups", initialGroup);
    expect(system.supabaseConnector.update).toHaveBeenCalledWith("groups", initialGroup.id, updatedGroup);
  });

  it("waits for the run in progress before returning", async () => {
    const firstGroup = buildGroupRecord();
    await system.db.insert(tables.syncQueue).values(buildOperationRecordFromEntity("insert", "groups", firstGroup));

    let resolveFirstInsert!: (value: { error: null }) => void;
    (system.supabaseConnector.insert as jest.Mock).mockImplementationOnce(
      () => new Promise((resolve) => (resolveFirstInsert = resolve)),
    );

    const firstRun = system.syncEngine.processLocalOperations();
    await waitFor(() => expect(system.supabaseConnector.insert).toHaveBeenCalledTimes(1));

    const secondGroup = buildGroupRecord();
    await system.db.insert(tables.syncQueue).values(buildOperationRecordFromEntity("update", "groups", secondGroup));

    const secondRun = system.syncEngine.processLocalOperations();
    resolveFirstInsert({ error: null });
    await secondRun;

    expect(system.supabaseConnector.update).toHaveBeenCalledWith("groups", secondGroup.id, secondGroup);
    expect(system.db.select().from(tables.syncQueue).all()).toEqual([]);
    await firstRun;
  });
});

describe("realtime updates", () => {
  it("should handle insert operations", async () => {
    await system.syncEngine.init();

    const remoteExpense = buildExpenseRecord(group);
    const message = buildRealtimeMessage("INSERT", "expenses", remoteExpense);
    system.supabaseConnector.handleRealtimeMessage("expenses", message);

    await waitFor(() => {
      const expenses = system.db.select().from(tables.expenses).all();
      expect(expenses.length).toBe(1);
      expect(expenses[0].id).toBe(remoteExpense.id);
    });
  });

  it("should handle update operations", async () => {
    await system.syncEngine.init();

    const initialExpense = buildExpenseRecord(group, {
      title: "initial expense title",
    });
    await system.db.insert(tables.expenses).values(initialExpense);

    const updatedExpense = {
      ...initialExpense,
      title: "updated expense title",
    };
    const message = buildRealtimeMessage("UPDATE", "expenses", updatedExpense);
    system.supabaseConnector.handleRealtimeMessage("expenses", message);

    await waitFor(() => {
      const expenses = system.db.select().from(tables.expenses).all();
      expect(expenses.length).toBe(1);
      expect(expenses[0].id).toBe(updatedExpense.id);
      expect(expenses[0].title).toBe(updatedExpense.title);
    });
  });

  it("should handle group update operations", async () => {
    await system.syncEngine.init();

    const initialGroup = buildGroupRecord({ name: "initial group name" });
    await system.db.insert(tables.groups).values(initialGroup);

    const updatedGroup = {
      ...initialGroup,
      name: "updated group name",
      members: JSON.stringify(["Alice", "Bob", "Charlie"]),
    };
    const message = buildRealtimeMessage("UPDATE", "groups", updatedGroup);
    system.supabaseConnector.handleRealtimeMessage("groups", message);

    await waitFor(() => {
      const [group] = system.db.select().from(tables.groups).all();
      expect(group.name).toBe("updated group name");
      expect(group.members).toBe(updatedGroup.members);
    });
  });

  it("should handle delete operations", async () => {
    await system.syncEngine.init();

    const initialExpense = buildExpenseRecord(group);
    await system.db.insert(tables.expenses).values(initialExpense);

    const message = buildRealtimeMessage("DELETE", "expenses", initialExpense);
    system.supabaseConnector.handleRealtimeMessage("expenses", message);

    await waitFor(() => {
      const expenses = system.db.select().from(tables.expenses).all();
      expect(expenses.length).toBe(0);
    });
  });
});

describe("realtime deletes", () => {
  it("ignores deletes of rows that aren't stored locally", async () => {
    await system.syncEngine.init();

    const localExpense = buildExpenseRecord(group);
    await system.db.insert(tables.expenses).values(localExpense);

    const listener = jest.fn();
    const unwatch = system.syncEngine.watchTable(tables.expenses, listener);

    const unknownExpense = buildExpenseRecord(group);
    system.supabaseConnector.handleRealtimeMessage(
      "expenses",
      buildRealtimeMessage("DELETE", "expenses", unknownExpense),
    );
    system.supabaseConnector.handleRealtimeMessage(
      "expenses",
      buildRealtimeMessage("DELETE", "expenses", localExpense),
    );

    await waitFor(() => {
      expect(system.db.select().from(tables.expenses).all()).toEqual([]);
    });
    expect(listener).toHaveBeenCalledTimes(1);

    unwatch();
  });
});
