import "./web-crypto";
import { createClient } from "@supabase/supabase-js";
import type { AuthError, PostgrestError, SupabaseClient, RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { authStorageTable } from "./db/schema";
import type { Database } from "./db/schema";
import { Env } from "./env";
import type { Row } from "./operation";
import type { System } from "./system";
import { createLogger } from "./utils";

const storageKey = "supabase.auth.token";
const codeVerifierKey = `${storageKey}-code-verifier`;

// PostgREST's max_rows (supabase/config.toml): a select never returns more rows.
const MAX_ROWS = 1000;

type QueryResult<T> = { data: T; error: null } | { data: null; error: PostgrestError };
type PulledChanges = { cursor: string; systemIdentifier: string; groups: Row[]; expenses: Row[] };
type GroupWithExpenses = { group: Row | null; expenses: Row[] };

const REQUEST_TIMEOUT_MS = 60_000;

const logger = createLogger("SupabaseConnector");

// A request that never settles would block every later sync.
const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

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
  private onRemoteChange?: (event: RealtimePostgresChangesPayload<Row>) => void;
  private onSubscribed?: () => void;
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
        flowType: "pkce",
      },
      global: { fetch: fetchWithTimeout },
    });
  }

  // Channels joined while the stored session loads stay anon: https://github.com/supabase/supabase-js/issues/1730
  startRealtime(onRemoteChange: (event: RealtimePostgresChangesPayload<Row>) => void, onSubscribed: () => void) {
    if (this.authSubscription) {
      return;
    }

    this.onRemoteChange = onRemoteChange;
    this.onSubscribed = onSubscribed;
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      this.followAccessToken(session?.access_token);
    });
    this.authSubscription = data.subscription;
  }

  async stopRealtime() {
    this.authSubscription?.unsubscribe();
    this.authSubscription = undefined;
    this.onRemoteChange = undefined;
    this.onSubscribed = undefined;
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
    for (const table of ["groups", "expenses"]) {
      this.client
        .channel(table, { config: { postgres_changes_options: { wait: true } } })
        .on<Row>("postgres_changes", { event: "*", schema: "public", table }, (event) => this.onRemoteChange?.(event))
        .subscribe((status) => {
          if (status === "SUBSCRIBED") {
            this.onSubscribed?.();
          }
        });
    }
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

  // Fails when this device didn't request the link: only the one that did has the verifier.
  exchangeCode(code: string) {
    return this.keepCodeVerifierOnError(() => this.client.auth.exchangeCodeForSession(code));
  }

  getUser() {
    return this.client.auth.getUser();
  }

  signInWithOtp(email: string) {
    return this.keepCodeVerifierOnError(() =>
      this.client.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: `${Env.SCHEME}://redirect?`,
          shouldCreateUser: true,
        },
      }),
    );
  }

  // supabase-js forgets the verifier after any error, but the last link received may still be valid.
  private async keepCodeVerifierOnError<T extends { error: AuthError | null }>(request: () => Promise<T>) {
    const codeVerifier = this.storage.getItem(codeVerifierKey);
    const response = await request();

    if (codeVerifier && response.error) {
      this.storage.setItem(codeVerifierKey, codeVerifier);
    }

    return response;
  }

  selectSingle(table: string, id: string) {
    return this.client.from(table).select().eq("id", id).single();
  }

  private async selectPages(table: string, filter: { column: string; value: string }): Promise<QueryResult<Row[]>> {
    const rows: Row[] = [];
    let lastId: string | undefined;

    while (true) {
      let query = this.client.from(table).select().eq(filter.column, filter.value).order("id").limit(MAX_ROWS);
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
  async pullChanges(since?: string): Promise<QueryResult<PulledChanges>> {
    const { data, error } = await this.client.rpc("pull_changes", since === undefined ? {} : { since });

    if (error) {
      return { data: null, error };
    }

    return { data, error: null };
  }

  async selectVisibleGroupIds(): Promise<QueryResult<string[]>> {
    const { data, error } = await this.client.from("groups").select("id").is("deletedAt", null);

    if (error) {
      return { data: null, error };
    }

    return { data: data.map(({ id }) => id), error: null };
  }

  async selectGroupWithExpenses(groupId: string): Promise<QueryResult<GroupWithExpenses>> {
    const [group, expenses] = await Promise.all([
      this.client.from("groups").select().eq("id", groupId).maybeSingle<Row>(),
      this.selectPages("expenses", { column: "groupId", value: groupId }),
    ]);

    if (group.error) {
      return { data: null, error: group.error };
    }

    if (expenses.error) {
      return { data: null, error: expenses.error };
    }

    return { data: { group: group.data, expenses: expenses.data }, error: null };
  }

  insert(table: string, data: Record<string, unknown>) {
    return this.client.from(table).insert(data);
  }

  // `single` makes the update fail when it matches no row: Supabase hides the rows the user can't access.
  update(table: string, id: string, data: Record<string, unknown>) {
    return this.client.from(table).update(data).eq("id", id).select("id").single();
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

  async signOut() {
    const { error } = await this.client.auth.signOut({ scope: "local" });
    if (error && this.hasLocalSession()) {
      throw error;
    }
  }

  async deleteAccount() {
    await this.client.rpc("delete_account").throwOnError();
    await this.client.auth.signOut({ scope: "local" });
  }
}

export { MAX_ROWS };
export type { GroupWithExpenses, PulledChanges, QueryResult };
