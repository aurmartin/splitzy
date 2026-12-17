import type { tables } from "@/lib/db/schema";

type Row = { id: string; [column: string]: unknown };

type SyncOperation = {
  id: string;
  operationType: "insert" | "update";
  entityId: string;
  entityTable: keyof typeof tables;
  changes: Record<string, unknown> | undefined;
  createdAt: Date;
};

export type { Row, SyncOperation };
