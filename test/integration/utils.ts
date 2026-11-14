import { createClient } from "@supabase/supabase-js";
import type { Session } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { Env } from "@/lib/env";
import type { Expense } from "@/lib/expenses";
import { encodeExpense } from "@/lib/expenses/repository";
import { encodeGroup } from "@/lib/groups";
import type { Group } from "@/lib/groups";
import { admin } from "@/test/integration/supabase";
import type { TestUser } from "@/test/integration/supabase";
import { buildExpense, buildGroup } from "@/test/factories";

const signIn = async (user: TestUser): Promise<Session> => {
  const client = createClient(Env.SUPABASE_URL, Env.SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await client.auth.signInWithPassword({ email: user.email, password: user.password });
  if (error) {
    throw error;
  }

  return data.session;
};

const createTestGroup = async (user: TestUser, overrides: Partial<Group> = {}) => {
  const group = buildGroup(overrides);

  const { error: groupError } = await admin.from("groups").insert({ ...encodeGroup(group), createdBy: user.id });
  if (groupError) {
    throw groupError;
  }

  const { error: memberError } = await admin.from("members").insert({ user_id: user.id, group_id: group.id });
  if (memberError) {
    throw memberError;
  }

  return group;
};

const createTestGroups = async (user: TestUser, count: number) => {
  const groups = Array.from({ length: count }, () => buildGroup());

  const { error: groupError } = await admin
    .from("groups")
    .insert(groups.map((group) => ({ ...encodeGroup(group), createdBy: user.id })));
  if (groupError) {
    throw groupError;
  }

  const { error: memberError } = await admin
    .from("members")
    .insert(groups.map((group) => ({ user_id: user.id, group_id: group.id })));
  if (memberError) {
    throw memberError;
  }

  return groups;
};

const createTestExpenses = async (group: Group, count = 1, overrides: Partial<Expense> = {}) => {
  const expenses = Array.from({ length: count }, () => buildExpense(group, overrides));

  const { error } = await admin.from("expenses").insert(expenses.map(encodeExpense));
  if (error) {
    throw error;
  }

  return expenses;
};

const renameGroup = async (groupId: string) => {
  const name = `Renamed ${randomUUID()}`;

  const { error } = await admin.from("groups").update({ name }).eq("id", groupId);
  if (error) {
    throw error;
  }

  return name;
};

const runSql = async (query: string) => {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  const response = await fetch(`${Env.SUPABASE_URL}/pg/query`, {
    method: "POST",
    headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  if (!response.ok) {
    throw new Error(`SQL query failed: ${await response.text()}`);
  }

  return (await response.json()) as Record<string, unknown>[];
};

const waitUntil = async (predicate: () => boolean, timeoutMs: number) => {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (predicate()) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  return predicate();
};

export { createTestExpenses, createTestGroup, createTestGroups, renameGroup, runSql, signIn, waitUntil };
