import { groupsTable, syncStateTable } from "@/lib/db/schema";
import { System } from "@/lib/system";
import { testSession } from "@/test/session";
import { clearDatabase, createDatabase } from "@/test/test-utils";

let system: System;
const leftGroupIds = new Set<string>();

beforeEach(async () => {
  clearDatabase(system.db);
  leftGroupIds.clear();
  // The cursor the pullChanges mock returns: by default, a sync pulls nothing new.
  system.db.insert(syncStateTable).values({ userId: testSession.user.id, cursor: "1", systemIdentifier: "1" }).run();
});

// Local writes sync in the background: let that sync finish before the next test clears the database.
afterEach(async () => {
  await system.syncEngine.sync().catch(() => {});
});

beforeAll(() => {
  system = new System(createDatabase());

  // By default, Supabase sees the local groups, minus the ones the user left.
  jest.mocked(system.supabaseConnector.selectVisibleGroupIds).mockImplementation(async () => ({
    data: system.db
      .select()
      .from(groupsTable)
      .all()
      .map(({ id }) => id)
      .filter((id) => !leftGroupIds.has(id)),
    error: null,
  }));
  jest.mocked(system.supabaseConnector.leaveGroup).mockImplementation(async (groupId) => {
    leftGroupIds.add(groupId);
    return { error: null } as never;
  });
});

afterAll(async () => {
  await system.dispose();
});

export { system };
