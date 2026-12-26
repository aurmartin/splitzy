import { SupabaseConnector } from "@/lib/supabase-connector";
import { SyncEngine } from "@/lib/sync-engine";
import { ServerConnector } from "@/lib/server-connector";
import { schemaMigrationsTable } from "@/lib/db/schema";
import type { Database } from "@/lib/db/schema";
import { retry } from "@/lib/utils";
import * as Sentry from "@sentry/react-native";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import type { AuthResponse } from "@supabase/supabase-js";

type Migration = {
  // Migrations must be synchronous: the drizzle SQLite drivers used here
  // (expo-sqlite, better-sqlite3) only support synchronous transactions.
  up: (db: Database) => void;
  version: number;
  name: string;
};

const getMigrations = (): Migration[] => [
  {
    version: 1,
    name: "Initial migration",
    up: (db: Database) => {
      db.run(`
        CREATE TABLE IF NOT EXISTS groups (
          id text PRIMARY KEY NOT NULL,
          name text NOT NULL,
          currency text NOT NULL,
          members text NOT NULL,
          createdAt text NOT NULL,
          updatedAt text NOT NULL,
          deletedAt text
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS auth_storage (
          key text PRIMARY KEY NOT NULL,
          value text NOT NULL
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS group_member_selections (
          groupId text PRIMARY KEY NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
          name text NOT NULL
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS expenses (
          id text PRIMARY KEY NOT NULL,
          groupId text NOT NULL,
          title text NOT NULL,
          payerName text NOT NULL,
          splitExpense text NOT NULL,
          date text NOT NULL,
          createdAt text NOT NULL,
          updatedAt text NOT NULL,
          deletedAt text,
          receipt text,
          kind text NOT NULL DEFAULT 'expense'
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS sync_queue (
          id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
          operationType text NOT NULL,
          entityTable text NOT NULL,
          entityId text NOT NULL,
          changes text,
          createdAt text NOT NULL
        );
      `);

      db.run(`
        CREATE TABLE IF NOT EXISTS sync_state (
          userId text,
          cursor text,
          systemIdentifier text
        );
      `);

      db.run("INSERT INTO sync_state DEFAULT VALUES");
    },
  },
];

export class System {
  supabaseConnector: SupabaseConnector;
  db: Database;
  syncEngine: SyncEngine;
  serverConnector: ServerConnector;

  constructor(database: Database) {
    this.db = database;
    System.initializeDatabase(database);
    this.supabaseConnector = new SupabaseConnector(this);
    this.serverConnector = new ServerConnector(this);

    this.syncEngine = new SyncEngine(this.supabaseConnector, this.db);
  }

  private static initializeDatabase(db: Database) {
    db.run("PRAGMA foreign_keys = ON");
    db.run(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY NOT NULL,
        appliedAt TEXT NOT NULL
      );
    `);

    const result = db.get<{ version: number }>("SELECT COALESCE(MAX(version), 0) as version FROM schema_migrations");
    const currentVersion = result.version;

    const migrations = getMigrations();

    for (const migration of migrations) {
      if (migration.version > currentVersion) {
        console.log(`Applying migration ${migration.version}: ${migration.name}`);

        try {
          // The transaction is rolled back automatically if the callback throws.
          db.transaction((tx) => {
            migration.up(tx);

            tx.insert(schemaMigrationsTable)
              .values({
                version: migration.version,
                appliedAt: new Date().toISOString(),
              })
              .run();
          });
          console.log(`Migration ${migration.version} applied successfully`);
        } catch (error) {
          console.error(`Migration ${migration.version} failed:`, error);
          throw error;
        }
      }
    }
  }

  async dispose() {
    await this.syncEngine.dispose();
  }

  async init() {
    await this.syncEngine.init();
  }

  signInWithCode(code: string) {
    return this.signIn(() => this.supabaseConnector.exchangeCode(code));
  }

  setSession(session: { access_token: string; refresh_token: string }) {
    return this.signIn(() => this.supabaseConnector.setSession(session));
  }

  async signOut() {
    await this.supabaseConnector.signOut();
    this.syncEngine.switchToUser(null);
  }

  async deleteAccount() {
    await this.supabaseConnector.deleteAccount();
    this.syncEngine.switchToUser(null);
  }

  private async signIn(authenticate: () => Promise<AuthResponse>) {
    // Opening the magic link brings the app back from Mail or Safari, and iOS often fails the
    // first request after that with "The network connection was lost".
    const authResponse = await retry(authenticate, {
      retries: 3,
      shouldRetry: ({ error }) => isAuthRetryableFetchError(error),
      onRetry: ({ error }, attempt) =>
        Sentry.addBreadcrumb({
          category: "auth",
          level: "warning",
          message: `Sign-in attempt ${attempt} failed: ${error?.message}`,
        }),
    });

    if (authResponse.error) {
      return authResponse;
    }

    // Signing in is the only way to change user: drop the previous user's data before syncing.
    if (authResponse.data.user) {
      this.syncEngine.switchToUser(authResponse.data.user.id);
    }

    await this.syncEngine.syncForPull();

    return authResponse;
  }
}
