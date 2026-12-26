import {
  authStorageTable,
  receiptSharingKey,
  expensesTable,
  groupsTable,
  syncQueue,
  syncStateTable,
  tables,
} from "@/lib/db/schema";
import type { Database, SyncQueueRecord, SyncableTable, Transaction } from "@/lib/db/schema";
import type { Row, SyncOperation } from "@/lib/operation";
import { MAX_ROWS } from "@/lib/supabase-connector";
import type { PulledChanges, QueryResult, SupabaseConnector } from "@/lib/supabase-connector";
import { asyncTime, createLogger } from "@/lib/utils";
import NetInfo from "@react-native-community/netinfo";
import * as Sentry from "@sentry/react-native";
import type { PostgrestError } from "@supabase/supabase-js";
import { asc, eq, getTableName, inArray } from "drizzle-orm";

type RemoteChanges = PulledChanges & {
  visibleGroupIds: string[];
  databaseChanged: boolean;
};

type TableListener = () => void;

const logger = createLogger("SyncEngine");

// PostgREST's answer to `.single()` when no row matches.
const ROW_NOT_FOUND_CODE = "PGRST116";

/// Response codes that we cannot recover from by retrying.
const FATAL_RESPONSE_CODES = [
  // Class 22 — Data Exception
  // Examples include data type mismatch.
  new RegExp("^22...$"),
  // Class 23 — Integrity Constraint Violation.
  // Examples include NOT NULL, FOREIGN KEY and UNIQUE violations.
  new RegExp("^23...$"),
  // INSUFFICIENT PRIVILEGE - typically a row-level security violation
  new RegExp("^42501$"),
  // The row to update doesn't exist, or the user lost access to it
  new RegExp(`^${ROW_NOT_FOUND_CODE}$`),
];

const DELETE_BATCH_SIZE = 500;

const unwrap = <T>(result: QueryResult<T>): T => {
  if (result.error) {
    throw result.error;
  }

  return result.data;
};

const getErrorCode = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;

class PushError extends Error {
  constructor(readonly cause: unknown) {
    super("Failed to push local operations");
    this.name = "PushError";
  }
}

class SyncEngine {
  private supabaseConnector: SupabaseConnector;
  private db: Database;
  private processQueueInterval?: number;
  private unwatchNetwork?: () => void;
  private runningSync?: Promise<void>;
  private queuedSync?: Promise<void>;
  private tableListeners: Record<string, TableListener[]> = {};

  constructor(supabaseConnector: SupabaseConnector, db: Database) {
    this.supabaseConnector = supabaseConnector;
    this.db = db;
  }

  async init() {
    logger.info("Initializing sync engine");

    if (!this.processQueueInterval) {
      this.processQueueInterval = setInterval(() => {
        if (this.hasLocalOperations()) {
          this.syncInBackground();
        }
      }, 5000);
    }

    this.unwatchNetwork ??= this.syncWhenBackOnline();

    try {
      await this.sync();
    } finally {
      // Realtime reconnects on its own once back online, so start it even if the initial sync failed.
      // Changes made while it's disconnected emit no event, so sync each time it subscribes.
      const syncInBackground = () => this.syncInBackground();
      this.supabaseConnector.startRealtime(syncInBackground, syncInBackground);
    }

    logger.info("Sync engine initialized");
  }

  async dispose() {
    if (this.processQueueInterval) {
      logger.info("Clearing process queue interval");
      clearInterval(this.processQueueInterval);
      this.processQueueInterval = undefined;
    }

    this.unwatchNetwork?.();
    this.unwatchNetwork = undefined;

    await this.supabaseConnector.stopRealtime();
    await (this.queuedSync ?? this.runningSync)?.catch(() => {});
  }

  // Realtime can reconnect before NetInfo notices the network is back: the sync it requests then fails.
  private syncWhenBackOnline() {
    let wasOffline = false;

    return NetInfo.addEventListener(({ isInternetReachable }) => {
      if (isInternetReachable && wasOffline) {
        this.syncInBackground();
      }

      if (isInternetReachable !== null) {
        wasOffline = !isInternetReachable;
      }
    });
  }

  async sync() {
    try {
      await this.requestSync();
    } catch (error) {
      throw error instanceof PushError ? error.cause : error;
    }
  }

  async syncForPull() {
    try {
      await this.requestSync();
    } catch (error) {
      if (!(error instanceof PushError)) {
        throw error;
      }
    }
  }

  private requestSync(): Promise<void> {
    if (this.queuedSync) {
      return this.queuedSync;
    }

    if (!this.runningSync) {
      return this.startSync();
    }

    const queuedSync = this.runningSync
      .catch(() => {})
      .then(() => {
        this.queuedSync = undefined;
        return this.startSync();
      });
    this.queuedSync = queuedSync;

    return queuedSync;
  }

  private syncInBackground() {
    this.sync().catch(() => {});
  }

  private startSync() {
    const runningSync = this.runSync().finally(() => {
      this.runningSync = undefined;
    });
    this.runningSync = runningSync;

    return runningSync;
  }

  private async runSync() {
    const networkState = await NetInfo.fetch();
    if (networkState.isInternetReachable === false) {
      throw new Error("The network is unreachable");
    }

    try {
      const userId = await this.getSessionUserId();

      if (!userId) {
        logger.info("No session, skipping the sync");
        return;
      }

      this.switchToUser(userId);

      // An operation Supabase keeps refusing stays queued: pull anyway, so that the remote changes still arrive.
      try {
        await this.pushLocalOperations();
      } catch (error) {
        throw new PushError(error);
      } finally {
        await asyncTime("[SYNC ENGINE] pull", () => this.pull());
      }
    } catch (error) {
      Sentry.captureException(error, { level: "error" });
      logger.error("Error during the sync", error);
      throw error;
    }
  }

  private async getSessionUserId() {
    const { data, error } = await this.supabaseConnector.getSession();

    if (error) {
      throw error;
    }

    return data.session?.user.id;
  }

  // Supabase answers for the session of the moment: another user's, or an anonymous one that can't write anything.
  private async requireUserSession() {
    if ((await this.getSessionUserId()) !== this.getSyncState().userId) {
      throw new Error("The user's session ended during the push");
    }
  }

  switchToUser(userId: string | null) {
    if (this.getSyncState().userId === userId) {
      return;
    }

    logger.info("The user changed, clearing the local data");

    this.db.transaction((tx) => {
      tx.delete(groupsTable).run();
      tx.delete(expensesTable).run();
      tx.delete(syncQueue).run();
      tx.delete(authStorageTable).where(eq(authStorageTable.key, receiptSharingKey)).run();
      tx.update(syncStateTable).set({ userId, cursor: null, systemIdentifier: null }).run();
    });

    this.notifyTableListeners(groupsTable);
    this.notifyTableListeners(expensesTable);
  }

  insert(table: SyncableTable, id: string, data: Record<string, unknown>) {
    return this.write("insert", table, id, data);
  }

  update(table: SyncableTable, id: string, data: Record<string, unknown>) {
    return this.write("update", table, id, data);
  }

  private async write(
    operationType: SyncOperation["operationType"],
    table: SyncableTable,
    id: string,
    data: Record<string, unknown>,
  ) {
    const fields = { ...data, id };
    const entityTable = getTableName(table);

    logger.debug(operationType, "operation table =", entityTable, "- id =", id);

    try {
      this.db.transaction((tx) => {
        if (operationType === "insert") {
          tx.insert(table).values(fields).run();
        } else {
          tx.update(table).set(fields).where(eq(table.id, id)).run();
        }

        tx.insert(syncQueue)
          .values({
            entityId: id,
            entityTable,
            operationType,
            changes: JSON.stringify(fields),
            createdAt: new Date().toISOString(),
          })
          .run();
      });

      this.notifyTableListeners(table);
      this.syncInBackground();
    } catch (error) {
      Sentry.captureException(error, { level: "error" });
      logger.error("Error writing row", operationType, id, error);
      throw error;
    }
  }

  private async pull() {
    const { userId } = this.getSyncState();
    const changes = await this.fetchChanges();

    if (this.getSyncState().userId !== userId) {
      logger.info("Another user signed in during the pull, dropping its changes");
      return;
    }

    const writtenRows = this.applyChanges(changes);

    if (writtenRows.groups > 0) {
      this.notifyTableListeners(groupsTable);
    }

    if (writtenRows.expenses > 0) {
      this.notifyTableListeners(expensesTable);
    }
  }

  private async fetchChanges(): Promise<RemoteChanges> {
    const { cursor, systemIdentifier } = this.getSyncState();

    const [changes, visibility] = await Promise.all([
      cursor === null ? this.supabaseConnector.pullChanges() : this.supabaseConnector.pullChanges(cursor),
      this.supabaseConnector.selectVisibleGroupIds(),
    ]);

    let pulled = unwrap(changes);
    const visibleGroupIds = unwrap(visibility);
    const databaseChanged = cursor !== null && pulled.systemIdentifier !== systemIdentifier;

    if (databaseChanged) {
      logger.info("The Supabase database changed, pulling every row");
      pulled = unwrap(await this.supabaseConnector.pullChanges());
    }

    const isFullPull = cursor === null || databaseChanged;
    const joinedGroups = isFullPull ? [] : await this.selectJoinedGroups(visibleGroupIds);

    logger.info(
      `Pulled ${pulled.groups.length} groups, ${pulled.expenses.length} expenses and ${joinedGroups.length} joined groups`,
    );

    return {
      cursor: pulled.cursor,
      systemIdentifier: pulled.systemIdentifier,
      groups: [...pulled.groups, ...joinedGroups.map(({ group }) => group)],
      expenses: [...pulled.expenses, ...joinedGroups.flatMap(({ expenses }) => expenses)],
      visibleGroupIds,
      databaseChanged,
    };
  }

  private applyChanges(changes: RemoteChanges) {
    return this.db.transaction((tx) => {
      const operations = this.getLocalOperations(tx);
      const written = { groups: 0, expenses: 0 };

      // The rows of the previous database may be gone from the new one: start over, keeping sync_queue.
      if (changes.databaseChanged) {
        written.groups += tx.delete(groupsTable).run().changes;
        written.expenses += tx.delete(expensesTable).run().changes;
      }

      written.groups += this.upsertRows(tx, groupsTable, changes.groups, operations);
      written.expenses += this.upsertRows(tx, expensesTable, changes.expenses, operations);

      const inaccessible = this.deleteInaccessibleRows(tx, changes.visibleGroupIds, operations);
      written.groups += inaccessible.groups;
      written.expenses += inaccessible.expenses;

      tx.update(syncStateTable).set({ cursor: changes.cursor, systemIdentifier: changes.systemIdentifier }).run();

      return written;
    });
  }

  private getSyncState() {
    return this.db.select().from(syncStateTable).get() ?? { userId: null, cursor: null, systemIdentifier: null };
  }

  private async selectJoinedGroups(visibleGroupIds: string[]) {
    const localGroupIds = new Set(
      this.db
        .select()
        .from(groupsTable)
        .all()
        .map(({ id }) => id),
    );
    const joinedGroupIds = visibleGroupIds.filter((id) => !localGroupIds.has(id));

    const results = await Promise.all(joinedGroupIds.map((id) => this.supabaseConnector.selectGroupWithExpenses(id)));

    return results.flatMap((result) => {
      const { group, expenses } = unwrap(result);

      return group ? [{ group, expenses }] : [];
    });
  }

  private upsertRows(tx: Transaction, table: SyncableTable, rows: Row[], operations: SyncOperation[]) {
    const tableOperations = operations.filter(({ entityTable }) => entityTable === getTableName(table));

    for (const row of rows) {
      const mergedRow = this.mergeLocalOperations(row, tableOperations);
      tx.insert(table).values(mergedRow).onConflictDoUpdate({ target: table.id, set: mergedRow }).run();
    }

    return rows.length;
  }

  private deleteInaccessibleRows(tx: Transaction, visibleGroupIds: string[], operations: SyncOperation[]) {
    if (visibleGroupIds.length >= MAX_ROWS) {
      logger.warn("The visible groups may be truncated, keeping the groups that look inaccessible");
      return { groups: 0, expenses: 0 };
    }

    const visibleIds = new Set(visibleGroupIds);
    const createdGroupIds = this.getCreatedIds(groupsTable, operations);
    const createdExpenseIds = this.getCreatedIds(expensesTable, operations);

    const inaccessibleGroupIds = tx
      .select({ id: groupsTable.id })
      .from(groupsTable)
      .all()
      .filter(({ id }) => !visibleIds.has(id) && !createdGroupIds.has(id))
      .map(({ id }) => id);

    const inaccessibleExpenseIds = tx
      .select({ id: expensesTable.id, groupId: expensesTable.groupId })
      .from(expensesTable)
      .all()
      .filter(({ id, groupId }) => !visibleIds.has(groupId) && !createdExpenseIds.has(id))
      .map(({ id }) => id);

    return {
      groups: this.deleteRows(tx, groupsTable, inaccessibleGroupIds),
      expenses: this.deleteRows(tx, expensesTable, inaccessibleExpenseIds),
    };
  }

  private getCreatedIds(table: SyncableTable, operations: SyncOperation[]) {
    return new Set(
      operations
        .filter(({ entityTable, operationType }) => entityTable === getTableName(table) && operationType === "insert")
        .map(({ entityId }) => entityId),
    );
  }

  private deleteRows(tx: Transaction, table: SyncableTable, ids: string[]) {
    for (let start = 0; start < ids.length; start += DELETE_BATCH_SIZE) {
      tx.delete(table)
        .where(inArray(table.id, ids.slice(start, start + DELETE_BATCH_SIZE)))
        .run();
    }

    return ids.length;
  }

  private mergeLocalOperations(entity: Row, operations: SyncOperation[]): Row {
    let result = entity;

    for (const operation of operations) {
      if (operation.entityId === entity.id && operation.operationType === "update") {
        result = { ...result, ...operation.changes };
      }
    }

    return result;
  }

  private async pushLocalOperations() {
    logger.debug("Processing queue...");

    while (true) {
      const operation = this.getNextLocalOperation();

      if (operation === null) {
        break;
      }

      logger.debug(
        "Processing operation id =",
        operation.id,
        "- type =",
        operation.operationType,
        "- entity =",
        operation.entityTable,
        "- entityId =",
        operation.entityId,
      );

      try {
        let result: { error: PostgrestError | null };
        const data = { ...operation.changes, id: operation.entityId };

        switch (operation.operationType) {
          case "insert":
            result = await this.supabaseConnector.insert(operation.entityTable, data);
            break;
          case "update":
            result = await this.supabaseConnector.update(operation.entityTable, operation.entityId, data);
            break;
          default:
            // `operationType` is free text in SQLite: never fall back to a remote delete.
            throw new Error(`Unknown operation type: ${operation.operationType satisfies never}`);
        }

        await this.requireUserSession();

        if (result.error) {
          throw result.error;
        }

        // Remove the operation from the queue
        await this.db.delete(syncQueue).where(eq(syncQueue.id, operation.id));
      } catch (error) {
        logger.error("Error processing operation.", operation, error);

        const code = getErrorCode(error);
        if (code !== undefined && FATAL_RESPONSE_CODES.some((regex) => regex.test(code))) {
          Sentry.captureException(error, { level: "error" });
          await this.rollback(operation, code);
        } else {
          throw error;
        }
      }
    }

    logger.debug("Queue processed successfully");
  }

  private async rollback(operation: SyncOperation, refusalCode: string) {
    logger.info("Rolling back operation", operation);

    const supabaseRow = await this.supabaseConnector.selectSingle(operation.entityTable, operation.entityId);
    await this.requireUserSession();

    if (supabaseRow.error && supabaseRow.error.code !== ROW_NOT_FOUND_CODE) {
      throw supabaseRow.error;
    }

    // The user can update every row they can read, so the update was sent without a session: keep it for the next sync.
    if (supabaseRow.data && refusalCode === ROW_NOT_FOUND_CODE) {
      throw new Error("The update found no row, but the row exists");
    }

    const table = tables[operation.entityTable] as SyncableTable;

    this.db.transaction((tx) => {
      // Remove the operation from the queue
      tx.delete(syncQueue).where(eq(syncQueue.id, operation.id)).run();

      // If the row exists in supabase, restore it under the edits still queued, else delete the row
      if (supabaseRow.data) {
        this.upsertRows(tx, table, [supabaseRow.data], this.getLocalOperations(tx));
      } else {
        tx.delete(table).where(eq(table.id, operation.entityId)).run();
        // A row the user lost access to comes back only with a full pull if they join its group again.
        tx.update(syncStateTable).set({ cursor: null }).run();
      }
    });

    this.notifyTableListeners(table);
  }

  hasLocalOperations() {
    return this.getNextLocalOperation() !== null;
  }

  private getNextLocalOperation(): SyncOperation | null {
    const rows = this.db.select().from(syncQueue).orderBy(asc(syncQueue.id)).limit(1).all();

    if (rows.length === 0) {
      return null;
    }

    return this.decodeOperation(rows[0]);
  }

  private getLocalOperations(tx: Transaction): SyncOperation[] {
    const rows = tx.select().from(syncQueue).orderBy(asc(syncQueue.id)).all();

    return rows.map((row) => this.decodeOperation(row));
  }

  private decodeOperation(row: SyncQueueRecord): SyncOperation {
    return {
      id: row.id,
      operationType: row.operationType as SyncOperation["operationType"],
      changes: row.changes ? JSON.parse(row.changes) : undefined,
      createdAt: new Date(row.createdAt),
      entityTable: row.entityTable as keyof typeof tables,
      entityId: row.entityId,
    };
  }

  watchTable(table: SyncableTable, listener: TableListener) {
    const tableName = getTableName(table);

    if (!this.tableListeners[tableName]) {
      this.tableListeners[tableName] = [];
    }

    this.tableListeners[tableName].push(listener);

    return () => {
      this.tableListeners[tableName] = this.tableListeners[tableName].filter((l) => l !== listener);
    };
  }

  private notifyTableListeners(table: SyncableTable) {
    const tableName = getTableName(table);

    if (this.tableListeners[tableName]) {
      this.tableListeners[tableName].forEach((listener) => listener());
    }
  }
}

export { SyncEngine };
