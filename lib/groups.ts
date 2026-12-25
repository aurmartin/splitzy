import { useSystem } from "@/components/system-provider";
import { DisplayableError } from "@/lib/displayable-error";
import { i18n } from "@/lib/i18n";
import type { GroupRecord } from "@/lib/db/schema";
import { authStorageTable, groupMemberSelectionsTable, groupsTable } from "@/lib/db/schema";
import { ExpenseService, ExpensesRepository } from "@/lib/expenses";
import type { Expense } from "@/lib/expenses";
import type { System } from "@/lib/system";
import { generateId, time } from "@/lib/utils";
import type { Currency } from "@/lib/money";
import { desc, eq, isNull } from "drizzle-orm";
import { useCallback, useEffect, useMemo, useState } from "react";

export type Group = {
  id: string;
  name: string;
  currency: Currency;
  members: string[];

  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | undefined;
};

export type GroupCreateParams = {
  name: string;
  currency: Currency;
  members: string[];
};

export type GroupUpdateParams = {
  name: string;
  members: string[];
};

export const GROUP_LIMIT = 90;

const groupLimitError = () =>
  new DisplayableError(i18n.t("groups.limitReachedTitle"), i18n.t("groups.limitReached", { limit: GROUP_LIMIT }));

const isGroupLimitError = (error: { code?: string; message: string }) =>
  error.code === "23514" && error.message === "group_limit_reached";

const isAlreadyMemberError = (error: { code?: string }) => error.code === "23505";

const countGroups = (system: System) =>
  system.db.select().from(groupsTable).where(isNull(groupsTable.deletedAt)).all().length;

export const useAddGroup = () => {
  const system = useSystem();

  return useCallback(async (params: GroupCreateParams) => addGroup(system, params), [system]);
};

export const addGroup = (system: System, params: GroupCreateParams) =>
  time("addGroup", () => _addGroup(system, params));

const _addGroup = async (system: System, params: GroupCreateParams) => {
  const { name, members } = validateNameAndMembers(params);

  if (countGroups(system) >= GROUP_LIMIT) {
    throw groupLimitError();
  }

  const id = generateId();
  const now = new Date();

  try {
    const fields = encodeGroup({
      id,
      name,
      currency: params.currency,
      members,
      createdAt: now,
      updatedAt: now,
      deletedAt: undefined,
    });

    await system.syncEngine.insert(groupsTable, id, fields);
  } catch (error) {
    console.error("Error creating group", error);
    throw error;
  }
};

export const useImportGroup = () => {
  const system = useSystem();

  return useCallback(async (groupId: string) => importGroup(system, groupId), [system]);
};

export const importGroup = async (system: System, groupId: string) => {
  if (!getGroupRow(system, groupId) && countGroups(system) >= GROUP_LIMIT) {
    throw groupLimitError();
  }

  const { data, error: userError } = await system.supabaseConnector.getUser();

  if (userError) {
    throw userError;
  }

  const { error } = await system.supabaseConnector.insert("members", {
    user_id: data.user.id,
    group_id: groupId,
  });

  if (error && !isAlreadyMemberError(error)) {
    throw isGroupLimitError(error) ? groupLimitError() : error;
  }

  await system.syncEngine.syncForPull();
};

const pendingInvitationKey = "pending-invitation";

// Stored rather than kept in memory: the app can be killed while the user reads the sign-in email.
export const savePendingInvitation = (system: System, groupId: string) => {
  system.db
    .insert(authStorageTable)
    .values({ key: pendingInvitationKey, value: groupId })
    .onConflictDoUpdate({ target: authStorageTable.key, set: { value: groupId } })
    .run();
};

export const getPendingInvitation = (system: System) =>
  system.db.select().from(authStorageTable).where(eq(authStorageTable.key, pendingInvitationKey)).get()?.value;

export const clearPendingInvitation = (system: System) => {
  system.db.delete(authStorageTable).where(eq(authStorageTable.key, pendingInvitationKey)).run();
};

function getGroups(system: System): Group[] {
  return system.db
    .select()
    .from(groupsTable)
    .where(isNull(groupsTable.deletedAt))
    .orderBy(desc(groupsTable.createdAt))
    .all()
    .map(decodeGroup);
}

const useGroupsUntimed = (): Group[] => {
  const system = useSystem();

  const initialGroups = useMemo(() => getGroups(system), [system]);

  const [groups, setGroups] = useState<Group[]>(initialGroups);

  useEffect(() => {
    return system.syncEngine.watchTable(groupsTable, () => setGroups(getGroups(system)));
  }, [system]);

  return groups;
};

export const useGroups = () => time("useGroups", useGroupsUntimed);

export const useGroup = (groupId: string): Group | undefined => {
  const system = useSystem();
  const initialGroup = useMemo(() => getGroupRow(system, groupId), [system, groupId]);
  const [group, setGroup] = useState(initialGroup);

  useEffect(() => {
    return system.syncEngine.watchTable(groupsTable, () => setGroup(getGroupRow(system, groupId)));
  }, [system, groupId]);

  return group;
};

export const useMe = (groupId: string): string => {
  const system = useSystem();
  const me = getMe(system, groupId);

  if (!me) {
    throw new Error("Me not found");
  }

  return me;
};

export const getMe = (system: System, groupId: string) =>
  system.db.select().from(groupMemberSelectionsTable).where(eq(groupMemberSelectionsTable.groupId, groupId)).get()
    ?.name ?? null;

export const setMe = (system: System, groupId: string, name: string) => {
  system.db
    .insert(groupMemberSelectionsTable)
    .values({ groupId, name })
    .onConflictDoUpdate({ target: groupMemberSelectionsTable.groupId, set: { name } })
    .run();
};

export const removeMe = (system: System, groupId: string) => {
  system.db.delete(groupMemberSelectionsTable).where(eq(groupMemberSelectionsTable.groupId, groupId)).run();
};

export const getGroupRow = (system: System, groupId: string): Group | undefined => {
  const group = system.db.select().from(groupsTable).where(eq(groupsTable.id, groupId)).limit(1).all();

  if (group.length === 0) {
    return undefined;
  }

  return decodeGroup(group[0]);
};

export const encodeGroup = (group: Group): GroupRecord => ({
  id: group.id,
  name: group.name,
  currency: group.currency,
  members: JSON.stringify(group.members),
  createdAt: group.createdAt.toISOString(),
  updatedAt: group.updatedAt.toISOString(),
  deletedAt: group.deletedAt?.toISOString() ?? null,
});

const decodeGroup = (groupRecord: GroupRecord): Group => {
  return {
    id: groupRecord.id,
    name: groupRecord.name as string,
    members: JSON.parse(groupRecord.members as string),
    currency: groupRecord.currency as Currency,
    createdAt: new Date(groupRecord.createdAt as string),
    updatedAt: new Date(groupRecord.updatedAt as string),
    deletedAt: groupRecord.deletedAt ? new Date(groupRecord.deletedAt as string) : undefined,
  };
};

// Members an expense of the group refers to, as payer or as participant.
// Expenses store member names, so these members can't be removed.
export const getMembersInExpenses = (expenses: Expense[]): Set<string> => {
  const members = new Set<string>();

  for (const expense of expenses) {
    members.add(expense.payerName);
    expense.splitExpense.members.forEach((member) => members.add(member));
    Object.keys(ExpenseService.getAmounts(expense)).forEach((member) => members.add(member));
  }

  return members;
};

const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "accent" }) === 0;

const validateNameAndMembers = (params: GroupUpdateParams): GroupUpdateParams => {
  const name = params.name.trim();
  const members = params.members.map((member) => member.trim()).filter((member) => member.length > 0);

  if (name.length === 0) {
    throw new DisplayableError(i18n.t("validation.invalidName"), i18n.t("validation.enterName"));
  }

  if (members.length === 0) {
    throw new DisplayableError(i18n.t("validation.invalidMembers"), i18n.t("validation.enterMember"));
  }

  const duplicate = members.find((member, index) => members.slice(0, index).some((other) => sameName(member, other)));
  if (duplicate) {
    throw new DisplayableError(
      i18n.t("validation.invalidMembers"),
      i18n.t("validation.duplicateMember", { member: duplicate }),
    );
  }

  return { name, members };
};

const validateGroupUpdateParams = (system: System, group: Group, params: GroupUpdateParams): GroupUpdateParams => {
  const { name, members } = validateNameAndMembers(params);

  const removed = group.members.filter((member) => !members.includes(member));
  const me = getMe(system, group.id);

  if (me && removed.includes(me)) {
    throw new DisplayableError(i18n.t("validation.cannotRemoveMember"), i18n.t("validation.cannotRemoveSelf"));
  }

  const membersInExpenses = getMembersInExpenses(ExpensesRepository.getGroupExpenses(system, group.id));
  const used = removed.find((member) => membersInExpenses.has(member));
  if (used) {
    throw new DisplayableError(
      i18n.t("validation.cannotRemoveMember"),
      i18n.t("validation.memberInExpenses", { member: used }),
    );
  }

  return { name, members };
};

const getGroupOrThrow = (system: System, groupId: string): Group => {
  const group = getGroupRow(system, groupId);

  if (!group) {
    throw new Error("Group not found");
  }

  return group;
};

export const updateGroup = async (system: System, groupId: string, params: GroupUpdateParams) => {
  const group = getGroupOrThrow(system, groupId);
  const { name, members } = validateGroupUpdateParams(system, group, params);

  await system.syncEngine.update(groupsTable, groupId, {
    name,
    members: JSON.stringify(members),
    updatedAt: new Date().toISOString(),
  });
};

export const deleteGroup = async (system: System, groupId: string) => {
  getGroupOrThrow(system, groupId);

  const now = new Date().toISOString();

  await system.syncEngine.update(groupsTable, groupId, {
    deletedAt: now,
    updatedAt: now,
  });

  removeMe(system, groupId);
};

// Needs the network, since the membership lives in Supabase only.
export const leaveGroup = async (system: System, groupId: string) => {
  // Sync first to push the pending changes: once out of the group, Supabase refuses them.
  await system.syncEngine.sync();

  if (system.syncEngine.hasLocalOperations()) {
    throw new Error("Pending changes could not be sent");
  }

  const { error } = await system.supabaseConnector.leaveGroup(groupId);

  if (error) {
    throw error;
  }

  // The group and its expenses are no longer visible remotely: syncing
  // removes them from the local database.
  await system.syncEngine.sync();
};
