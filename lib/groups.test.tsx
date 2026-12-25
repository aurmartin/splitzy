import { tables } from "@/lib/db/schema";
import { ExpensesRepository, encodeExpense } from "@/lib/expenses/repository";
import {
  GROUP_LIMIT,
  addGroup,
  deleteGroup,
  encodeGroup,
  getGroupRow,
  getMe,
  importGroup,
  leaveGroup,
  updateGroup,
  useGroups,
} from "@/lib/groups";
import { system } from "@/test/system-setup";
import { buildEqualSplit, buildExpense, buildGroup, createExpense, createGroup } from "@/test/factories";
import { render, screen, waitFor } from "@/test/test-utils";
import { eq } from "drizzle-orm";
import NetInfo from "@react-native-community/netinfo";
import type { NetInfoState } from "@react-native-community/netinfo";
import { Text } from "react-native";

const group = buildGroup({ name: "Trip", members: ["Alice", "Bob"] });
const groupId = group.id;

const limitError = { title: "Too many groups", message: "You can be in at most 90 groups. Leave or delete one first." };

const queuedOperations = () =>
  system.db.select().from(tables.syncQueue).where(eq(tables.syncQueue.entityId, groupId)).all();

beforeEach(() => {
  createGroup(system, group, { me: "Alice" });
});

describe("addGroup", () => {
  const params = { name: "Tokyo", currency: "JPY" as const, members: ["Alice"] };

  const groupCount = () => system.db.select().from(tables.groups).all().length;

  it("trims the name and the members", async () => {
    await addGroup(system, { ...params, name: " Tokyo ", members: [" Alice", "Bob ", " "] });

    const added = system.db.select().from(tables.groups).where(eq(tables.groups.name, "Tokyo")).get()!;
    expect(JSON.parse(added.members)).toEqual(["Alice", "Bob"]);
  });

  it("refuses duplicate members", async () => {
    await expect(addGroup(system, { ...params, members: ["Alice", "alice "] })).rejects.toMatchObject({
      title: "Invalid members",
      message: "alice is already in the group",
    });
  });

  it("refuses a group beyond the limit, without writing anything", async () => {
    for (let i = 1; i < GROUP_LIMIT; i++) {
      createGroup(system);
    }

    await expect(addGroup(system, params)).rejects.toMatchObject(limitError);

    expect(groupCount()).toBe(GROUP_LIMIT);
    expect(system.db.select().from(tables.syncQueue).all()).toEqual([]);
  });

  it("doesn't count deleted groups", async () => {
    for (let i = 1; i < GROUP_LIMIT; i++) {
      createGroup(system, { deletedAt: new Date() });
    }

    await addGroup(system, params);

    expect(groupCount()).toBe(GROUP_LIMIT + 1);
  });
});

describe("updateGroup", () => {
  it("renames the group and adds members", async () => {
    await updateGroup(system, groupId, {
      name: "  Road trip ",
      members: ["Alice", "Bob", " Charlie ", ""],
    });

    const group = getGroupRow(system, groupId)!;
    expect(group.name).toBe("Road trip");
    expect(group.members).toEqual(["Alice", "Bob", "Charlie"]);

    const [operation] = queuedOperations();
    expect(operation.operationType).toBe("update");
    expect(JSON.parse(operation.changes!)).toMatchObject({
      name: "Road trip",
      members: JSON.stringify(["Alice", "Bob", "Charlie"]),
    });
  });

  it("removes a member no expense refers to", async () => {
    await updateGroup(system, groupId, { name: "Trip", members: ["Alice"] });

    expect(getGroupRow(system, groupId)!.members).toEqual(["Alice"]);
  });

  it.each([
    [{ name: " ", members: ["Alice"] }, "Please enter a name"],
    [{ name: "Trip", members: [""] }, "Please enter at least one member"],
    [{ name: "Trip", members: ["Alice", "Bob", "bob"] }, "bob is already in the group"],
    [{ name: "Trip", members: ["Bob"] }, "You can't remove yourself. Leave the group instead."],
  ])("refuses %j", async (params, message) => {
    await expect(updateGroup(system, groupId, params)).rejects.toEqual(expect.objectContaining({ message }));

    expect(getGroupRow(system, groupId)!.members).toEqual(["Alice", "Bob"]);
    expect(queuedOperations()).toEqual([]);
  });

  it.each([
    ["the payer", "Bob", ["Alice"]],
    ["a participant", "Alice", ["Alice", "Bob"]],
  ])("refuses to remove %s of an expense", async (_role, payerName, splitMembers) => {
    createExpense(system, group, {
      payerName,
      splitExpense: buildEqualSplit(group, 1000, splitMembers),
    });

    await expect(updateGroup(system, groupId, { name: "Trip", members: ["Alice"] })).rejects.toMatchObject({
      title: "Can't remove this member",
      message: "Bob appears in the group's expenses. Delete them first.",
    });

    expect(getGroupRow(system, groupId)!.members).toEqual(["Alice", "Bob"]);
  });
});

describe("deleteGroup", () => {
  it("soft deletes the group and hides it from the group list", async () => {
    createGroup(system, { name: "Other group" });

    await deleteGroup(system, groupId);

    expect(getGroupRow(system, groupId)!.deletedAt).toBeInstanceOf(Date);
    expect(getMe(system, groupId)).toBeNull();

    const [operation] = queuedOperations();
    expect(operation.operationType).toBe("update");
    expect(JSON.parse(operation.changes!).deletedAt).toEqual(expect.any(String));

    const GroupNames = () => (
      <Text>
        {useGroups()
          .map((group) => group.name)
          .join(", ")}
      </Text>
    );
    await render(<GroupNames />, system);
    screen.getByText("Other group");
  });
});

describe("leaveGroup", () => {
  it("clears only the missing group's selected member when syncing after leaving on another device", async () => {
    const other = createGroup(system, {}, { me: "Bob" });
    jest
      .mocked(system.supabaseConnector.selectVisibleGroupIds)
      .mockResolvedValueOnce({ data: [other.id], error: null });

    await system.syncEngine.sync();

    expect(getGroupRow(system, groupId)).toBeUndefined();
    expect(getMe(system, groupId)).toBeNull();
    expect(getMe(system, other.id)).toBe("Bob");
  });

  it("removes the group even when a sync was running", async () => {
    let releaseRunningPull!: () => void;
    jest.mocked(system.supabaseConnector.pullChanges).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          releaseRunningPull = () =>
            resolve({
              data: { cursor: "1", systemIdentifier: "1", groups: [encodeGroup(group)], expenses: [] },
              error: null,
            });
        }),
    );
    jest.mocked(system.supabaseConnector.selectVisibleGroupIds).mockResolvedValueOnce({ data: [groupId], error: null });
    const runningSync = system.syncEngine.sync();
    await waitFor(() => expect(system.supabaseConnector.pullChanges).toHaveBeenCalled());

    const leaving = leaveGroup(system, groupId);
    releaseRunningPull();
    await Promise.all([runningSync, leaving]);

    expect(system.supabaseConnector.leaveGroup).toHaveBeenCalledWith(groupId);
    expect(getGroupRow(system, groupId)).toBeUndefined();
  });

  it("removes the membership, then the local group and its expenses", async () => {
    createExpense(system, group);

    await leaveGroup(system, groupId);

    expect(system.supabaseConnector.leaveGroup).toHaveBeenCalledWith(groupId);
    // Supabase no longer lists the group once left: the sync
    // deletes the local rows.
    expect(getGroupRow(system, groupId)).toBeUndefined();
    expect(system.db.select().from(tables.expenses).all()).toEqual([]);
    expect(getMe(system, groupId)).toBeNull();
  });

  it("keeps the group and its queued changes when offline", async () => {
    const fetchNetInfo = jest.mocked(NetInfo.fetch);
    const defaultFetchNetInfo = fetchNetInfo.getMockImplementation();
    fetchNetInfo.mockResolvedValue({ isInternetReachable: false } as NetInfoState);

    try {
      await updateGroup(system, groupId, { name: "Road trip", members: ["Alice", "Bob"] });

      await expect(leaveGroup(system, groupId)).rejects.toThrow("The network is unreachable");
    } finally {
      fetchNetInfo.mockImplementation(defaultFetchNetInfo);
    }

    expect(system.supabaseConnector.leaveGroup).not.toHaveBeenCalled();
    expect(queuedOperations()).toHaveLength(1);
    expect(getMe(system, groupId)).toBe("Alice");
  });

  it("keeps the group when a change made during the sync before leaving isn't sent yet", async () => {
    jest.mocked(system.supabaseConnector.pullChanges).mockImplementationOnce(async () => {
      await updateGroup(system, groupId, { name: "Road trip", members: ["Alice", "Bob"] });
      return { data: { cursor: "1", systemIdentifier: "1", groups: [], expenses: [] }, error: null };
    });

    await expect(leaveGroup(system, groupId)).rejects.toThrow("Pending changes could not be sent");

    expect(system.supabaseConnector.leaveGroup).not.toHaveBeenCalled();
    expect(getGroupRow(system, groupId)!.name).toBe("Road trip");
  });

  it("keeps the group when Supabase refuses", async () => {
    (system.supabaseConnector.leaveGroup as jest.Mock).mockResolvedValueOnce({
      error: { message: "Network request failed" },
    });

    await expect(leaveGroup(system, groupId)).rejects.toEqual({
      message: "Network request failed",
    });

    expect(getGroupRow(system, groupId)).toBeDefined();
    expect(getMe(system, groupId)).toBe("Alice");
  });
});

describe("importGroup", () => {
  let getUser: jest.SpyInstance;

  beforeEach(() => {
    getUser = jest
      .spyOn(system.supabaseConnector, "getUser")
      .mockResolvedValue({ data: { user: { id: "user-1" } }, error: null } as never);
  });

  afterEach(() => getUser.mockRestore());

  it("joins the group, then syncs", async () => {
    await importGroup(system, "group-2");

    expect(system.supabaseConnector.insert).toHaveBeenCalledWith("members", {
      user_id: "user-1",
      group_id: "group-2",
    });
    expect(system.supabaseConnector.pullChanges).toHaveBeenCalled();
  });

  it("shows the imported group and its expenses even when another group's update fails", async () => {
    system.db
      .insert(tables.syncQueue)
      .values({
        entityTable: "groups",
        entityId: groupId,
        operationType: "update",
        changes: JSON.stringify({ name: group.name }),
        createdAt: new Date().toISOString(),
      })
      .run();
    jest.mocked(system.supabaseConnector.update).mockRejectedValueOnce(new Error("Push failed"));
    const importedGroup = buildGroup();
    const importedExpense = buildExpense(importedGroup);
    jest
      .mocked(system.supabaseConnector.selectVisibleGroupIds)
      .mockResolvedValueOnce({ data: [groupId, importedGroup.id], error: null });
    jest.mocked(system.supabaseConnector.selectGroupWithExpenses).mockResolvedValueOnce({
      data: { group: encodeGroup(importedGroup), expenses: [encodeExpense(importedExpense)] },
      error: null,
    });

    await importGroup(system, importedGroup.id);

    expect(queuedOperations()).toHaveLength(1);
    expect(getGroupRow(system, importedGroup.id)).toEqual(importedGroup);
    expect(ExpensesRepository.getGroupExpenses(system, importedGroup.id)).toEqual([importedExpense]);
  });

  it("fails when Supabase refuses the membership", async () => {
    (system.supabaseConnector.insert as jest.Mock).mockResolvedValueOnce({
      error: { message: "new row violates row-level security policy" },
    });

    await expect(importGroup(system, "group-2")).rejects.toEqual({
      message: "new row violates row-level security policy",
    });
  });

  it("syncs when the user is already in the group", async () => {
    jest.mocked(system.supabaseConnector.insert).mockResolvedValueOnce({
      error: { code: "23505", message: 'duplicate key value violates unique constraint "members_pkey"' },
    } as never);

    await importGroup(system, groupId);

    expect(system.supabaseConnector.pullChanges).toHaveBeenCalled();
  });

  it("explains the refusal when the user is in too many groups", async () => {
    (system.supabaseConnector.insert as jest.Mock).mockResolvedValueOnce({
      error: { code: "23514", message: "group_limit_reached" },
    });

    await expect(importGroup(system, "group-2")).rejects.toMatchObject(limitError);
  });

  it("refuses a group beyond the limit without calling Supabase", async () => {
    for (let i = 1; i < GROUP_LIMIT; i++) {
      createGroup(system);
    }

    await expect(importGroup(system, "group-2")).rejects.toMatchObject(limitError);

    expect(system.supabaseConnector.insert).not.toHaveBeenCalled();
  });

  it("lets the user rejoin one of their groups at the limit", async () => {
    for (let i = 1; i < GROUP_LIMIT; i++) {
      createGroup(system);
    }

    await importGroup(system, groupId);

    expect(system.supabaseConnector.insert).toHaveBeenCalled();
  });
});
