import { syncQueue, tables } from "@/lib/db/schema";
import { encodeGroup, getGroupRow, importGroup } from "@/lib/groups";
import type { Group } from "@/lib/groups";
import { System } from "@/lib/system";
import { admin, createTestUser } from "@/test/integration/supabase";
import type { TestUser } from "@/test/integration/supabase";
import { createTestGroup, createTestGroups, signIn, waitUntil } from "@/test/integration/utils";
import { buildGroup } from "@/test/factories";
import { createDatabase } from "@/test/test-utils";

jest.unmock("@/lib/supabase-connector");

const SUPABASE_GROUP_LIMIT = 100;

const limitError = { title: "Too many groups", message: "You can be in at most 90 groups. Leave or delete one first." };

describe("group limit", () => {
  let user: TestUser;
  let groups: Group[];
  let otherGroup: Group;
  let system: System;

  const memberIds = async (groupId: string) => {
    const { data } = await admin.from("members").select("user_id").eq("group_id", groupId);
    return data!.map(({ user_id }) => user_id);
  };

  const remoteGroups = async (groupId: string) => (await admin.from("groups").select().eq("id", groupId)).data;

  beforeEach(async () => {
    const otherUser = await createTestUser();
    user = await createTestUser();
    groups = await createTestGroups(user, SUPABASE_GROUP_LIMIT);
    otherGroup = await createTestGroup(otherUser);

    system = new System(createDatabase());
    await system.supabaseConnector.setSession(await signIn(user));
    system.syncEngine.switchToUser(user.id);
  });

  afterEach(async () => {
    await system.dispose();
  });

  it("refuses to create a group beyond the limit", async () => {
    const group = buildGroup();

    const { error } = await system.supabaseConnector.insert("groups", encodeGroup(group));

    expect(error).toMatchObject({ code: "23514", message: "group_limit_reached" });
    expect(await remoteGroups(group.id)).toEqual([]);
  });

  it("refuses to join a group beyond the limit, even when the device hasn't pulled the groups", async () => {
    await expect(importGroup(system, otherGroup.id)).rejects.toMatchObject(limitError);

    expect(await memberIds(otherGroup.id)).not.toContain(user.id);
  });

  it("doesn't count deleted groups", async () => {
    await admin.from("groups").update({ deletedAt: new Date().toISOString() }).eq("id", groups[0].id);

    await importGroup(system, otherGroup.id);

    expect(await memberIds(otherGroup.id)).toContain(user.id);
    expect(getGroupRow(system, otherGroup.id)).toBeDefined();
  });

  it("doesn't count the group being joined", async () => {
    const { error } = await system.supabaseConnector.insert("members", { user_id: user.id, group_id: groups[0].id });

    expect(error).toMatchObject({ code: "23505" });
  });

  it("drops a group created offline once Supabase refuses it", async () => {
    const group = buildGroup();

    await system.syncEngine.insert(tables.groups, group.id, encodeGroup(group));

    expect(await waitUntil(() => system.db.select().from(syncQueue).all().length === 0, 5000)).toBe(true);
    expect(getGroupRow(system, group.id)).toBeUndefined();
    expect(await remoteGroups(group.id)).toEqual([]);
  });
});
