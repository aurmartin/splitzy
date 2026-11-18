import { createClient } from "@supabase/supabase-js";
import type { PostgrestError, SupabaseClient, RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { authStorageTable } from "./db/schema";
import type { Database, tables } from "./db/schema";
import { Env } from "./env";
import type { OperationType, RemoteOperation, Row } from "./operation";
import type { System } from "./system";
import { createLogger } from "./utils";

const storageKey = "supabase.auth.token";

const SELECT_PAGE_SIZE = 1000;

type TableName = Exclude<keyof typeof tables, "syncQueue">;
type RealtimeEventListener = (operation: RemoteOperation) => void;
type PulledChanges = { cursor: string; systemIdentifier: string; groups: Row[]; expenses: Row[] };

const logger = createLogger("SupabaseConnector");

const createAuthStorage = (db: Database) => ({
  getItem(key: string) {
    return db.select().from(authStorageTable).where(eq(authStorageTable.key, key)).get()?.value ?? null;
  },
  setItem(key: string, value: string) {
    db.insert(authStorageTable)
      .values({ key, value })
      .onConflictDoUpdate({ target: authStorageTable.key, set: { value } })
      .run();
  },
  removeItem(key: string) {
    db.delete(authStorageTable).where(eq(authStorageTable.key, key)).run();
  },
});

export class SupabaseConnector {
  private readonly storage: ReturnType<typeof createAuthStorage>;
  private client: SupabaseClient;
  private realtimeEventListeners: Record<TableName, RealtimeEventListener[]>;
  private authSubscription: { unsubscribe: () => void } | undefined;
  private realtimeAccessToken: string | undefined;
  private realtimeUpdate: Promise<void> = Promise.resolve();

  constructor(system: System) {
    this.storage = createAuthStorage(system.db);
    this.client = createClient(Env.SUPABASE_URL, Env.SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        storage: this.storage,
        storageKey,
      },
    });

    this.realtimeEventListeners = {
      groups: [],
      expenses: [],
    };
  }

  // Channels joined while the stored session loads stay anon: https://github.com/supabase/supabase-js/issues/1730
  startRealtime() {
    if (this.authSubscription) {
      return;
    }

    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      this.followAccessToken(session?.access_token);
    });
    this.authSubscription = data.subscription;
  }

  async stopRealtime() {
    this.authSubscription?.unsubscribe();
    this.authSubscription = undefined;
    this.followAccessToken(undefined);
    await this.realtimeUpdate;
  }

  private followAccessToken(accessToken: string | undefined) {
    if (accessToken === this.realtimeAccessToken) {
      return;
    }

    this.realtimeAccessToken = accessToken;
    this.realtimeUpdate = this.realtimeUpdate
      .then(async () => {
        if (accessToken !== this.realtimeAccessToken) {
          return;
        }

        if (!accessToken) {
          await this.client.removeAllChannels();
          return;
        }

        await this.client.realtime.setAuth(accessToken);

        if (this.client.getChannels().length === 0) {
          this.realtimeSubscribe();
        }
      })
      .catch((error) => {
        if (accessToken === this.realtimeAccessToken) {
          this.realtimeAccessToken = undefined;
        }
        logger.error("Error updating realtime channels", error);
      });
  }

  private realtimeSubscribe() {
    Object.keys(this.realtimeEventListeners).forEach((table) => this.realtimeSubscribeToTable(table as TableName));
  }

  private realtimeSubscribeToTable(table: TableName) {
    this.client
      .channel(table)
      .on<Row>("postgres_changes", { event: "*", schema: "public", table }, (message) =>
        this.handleRealtimeMessage(table, message),
      )
      .subscribe();
  }

  handleRealtimeMessage(table: TableName, payload: RealtimePostgresChangesPayload<Row>) {
    const remoteOperation = this.remoteOperationFromPayload(table, payload);

    this.realtimeEventListeners[table].forEach((listener) => listener(remoteOperation));
  }

  private remoteOperationFromPayload(table: TableName, payload: RealtimePostgresChangesPayload<Row>): RemoteOperation {
    let type: OperationType;
    let entityId: string;

    switch (payload.eventType) {
      case "INSERT":
        type = "insert";
        entityId = payload.new.id;
        break;
      case "UPDATE":
        type = "update";
        entityId = payload.new.id;
        break;
      case "DELETE":
        type = "delete";
        // `old` only holds the replica identity columns, which always include the primary key.
        entityId = payload.old.id!;
        break;
    }

    return {
      operationType: type,
      changes: payload.new,
      entityTable: table,
      entityId,
    };
  }

  addRealtimeEventListener(table: TableName, listener: RealtimeEventListener) {
    this.realtimeEventListeners[table].push(listener);
  }

  hasLocalSession() {
    return Boolean(this.storage.getItem(storageKey));
  }

  getSession() {
    return this.client.auth.getSession();
  }

  setSession(session: { access_token: string; refresh_token: string }) {
    return this.client.auth.setSession(session);
  }

  getUser() {
    return this.client.auth.getUser();
  }

  signInWithOtp(email: string) {
    return this.client.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: `${Env.SCHEME}://redirect?`,
        shouldCreateUser: true,
      },
    });
  }

  selectSingle(table: string, id: string) {
    return this.client.from(table).select().eq("id", id).single();
  }

  async selectAll(
    table: string,
    pageSize = SELECT_PAGE_SIZE,
  ): Promise<{ data: Row[]; error: null } | { data: null; error: PostgrestError }> {
    const rows: Row[] = [];
    let lastId: string | undefined;

    while (true) {
      let query = this.client.from(table).select().order("id").limit(pageSize);
      if (lastId !== undefined) {
        query = query.gt("id", lastId);
      }

      const { data, error } = await query;

      if (error) {
        return { data: null, error };
      }

      if (data.length === 0) {
        return { data: rows, error: null };
      }

      rows.push(...data);
      lastId = data[data.length - 1].id;
    }
  }

  /**
   * Returns the groups and expenses written since `since`, or all of them without it.
   *
   * - Pass the `cursor` of the previous pull, and store it only once its rows are saved locally.
   * - The same rows can come back in several pulls: save them with an upsert.
   * - Deleted rows, and rows the user lost access to (left group, deleted membership), never come back:
   *   the pull can't tell them apart from unchanged rows.
   * - The existing rows of a group the user just joined don't come back either: they're older than the cursor.
   * - A cursor only works on the database that returned it. When `systemIdentifier` differs from the one
   *   stored with the cursor, pull again without `since`. A backup restored on the same database keeps
   *   its `systemIdentifier`: the clients won't notice it.
   * - There is no pagination: a pull without `since` returns every row in one response.
   */
  async pullChanges(
    since?: string,
  ): Promise<{ data: PulledChanges; error: null } | { data: null; error: PostgrestError }> {
    const { data, error } = await this.client.rpc("pull_changes", since === undefined ? {} : { since });

    if (error) {
      return { data: null, error };
    }

    return { data, error: null };
  }

  insert(table: string, data: Record<string, unknown>) {
    return this.client.from(table).insert(data);
  }

  update(table: string, id: string, data: Record<string, unknown>) {
    return this.client.from(table).update(data).eq("id", id);
  }

  delete(table: string, id: string) {
    return this.client.from(table).delete().eq("id", id);
  }

  // Deletes the signed-in user's membership: the group and its expenses are
  // then no longer visible to them.
  async leaveGroup(groupId: string) {
    const { data, error } = await this.getUser();

    if (error) {
      return { error };
    }

    return this.client.from("members").delete().eq("user_id", data.user.id).eq("group_id", groupId);
  }
}

export type { PulledChanges, RealtimePostgresChangesPayload };
