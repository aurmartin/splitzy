import { tables } from "@/lib/db/schema";
import { DisplayableError } from "@/lib/displayable-error";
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
import { buildEqualSplit, buildGroup, createExpense, createGroup } from "@/test/factories";
import { render, screen } from "@/test/test-utils";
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

    await expect(updateGroup(system, groupId, { name: "Trip", members: ["Alice"] })).rejects.toEqual(
      new DisplayableError("Can't remove this member", "Bob appears in the group's expenses. Delete them first."),
    );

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
    jest.mocked(system.supabaseConnector.selectAll).mockResolvedValueOnce({ data: [encodeGroup(other)], error: null });

    await system.syncEngine.syncTableFromRemote(tables.groups);

    expect(getGroupRow(system, groupId)).toBeUndefined();
    expect(getMe(system, groupId)).toBeNull();
    expect(getMe(system, other.id)).toBe("Bob");
  });

  it("removes the membership, then the local group and its expenses", async () => {
    createExpense(system, group);

    await leaveGroup(system, groupId);

    expect(system.supabaseConnector.leaveGroup).toHaveBeenCalledWith(groupId);
    // Supabase no longer returns the group (mocked as empty): the sync
    // deletes the local rows.
    expect(getGroupRow(system, groupId)).toBeUndefined();
    expect(system.db.select().from(tables.expenses).all()).toEqual([]);
    expect(getMe(system, groupId)).toBeNull();
  });

  it("keeps the group and its queued changes when they can't be sent", async () => {
    const fetchNetInfo = jest.mocked(NetInfo.fetch);
    const defaultFetchNetInfo = fetchNetInfo.getMockImplementation();
    fetchNetInfo.mockResolvedValue({ isInternetReachable: null } as NetInfoState);

    try {
      await updateGroup(system, groupId, { name: "Road trip", members: ["Alice", "Bob"] });

      await expect(leaveGroup(system, groupId)).rejects.toThrow("Pending changes could not be sent");
    } finally {
      fetchNetInfo.mockImplementation(defaultFetchNetInfo);
    }

    expect(system.supabaseConnector.leaveGroup).not.toHaveBeenCalled();
    expect(queuedOperations()).toHaveLength(1);
    expect(getMe(system, groupId)).toBe("Alice");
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

  it("joins the group, then syncs groups from Supabase", async () => {
    const syncTableFromRemote = jest.spyOn(system.syncEngine, "syncTableFromRemote");

    try {
      await importGroup(system, "group-2");

      expect(system.supabaseConnector.insert).toHaveBeenCalledWith("members", {
        user_id: "user-1",
        group_id: "group-2",
      });
      expect(syncTableFromRemote).toHaveBeenCalled();
    } finally {
      syncTableFromRemote.mockRestore();
    }
  });

  it("fails when Supabase refuses the membership", async () => {
    (system.supabaseConnector.insert as jest.Mock).mockResolvedValueOnce({
      error: { message: "new row violates row-level security policy" },
    });

    await expect(importGroup(system, "group-2")).rejects.toEqual({
      message: "new row violates row-level security policy",
    });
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
