import type { tables } from "@/lib/db/schema";

type OperationType = "insert" | "update" | "delete";

type Row = { id: string; [column: string]: unknown };

type SyncOperation = {
  id: string;
  operationType: OperationType;
  entityId: string;
  entityTable: keyof typeof tables;
  changes: Record<string, unknown> | undefined;
  createdAt: Date;
};

type RemoteOperation = Omit<SyncOperation, "createdAt" | "id">;

export { type OperationType, type RemoteOperation, type Row, type SyncOperation };
