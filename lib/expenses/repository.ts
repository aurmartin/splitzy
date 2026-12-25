import { expensesTable } from "@/lib/db/schema";
import type { ExpenseRecord } from "@/lib/db/schema";
import type { System } from "@/lib/system";
import { Money } from "@/lib/money";
import type { Currency } from "@/lib/money";
import { and, desc, eq, isNull } from "drizzle-orm";

import type { Expense, ExpenseUpdateParams, Receipt } from "./types";

// The JSON shapes of `splitExpense` and `receipt` as stored in SQLite.
type MoneyRecord = {
  amount: number;
  currency: Currency;
  precision: number;
};

type ReceiptRecord = {
  title: string;
  date: string;
  total: MoneyRecord;
  items: {
    description: string;
    humanReadableDescription: string;
    price: MoneyRecord;
    paid_for: string[];
  }[];
};

type SplitRecord = { total: MoneyRecord; members: string[] } & (
  | { type: "percentage"; ratios: { [member: string]: number } }
  | { type: "equal" }
  | { type: "amount"; amounts: Record<string, MoneyRecord> }
  | { type: "receipt"; receipt: ReceiptRecord }
);

function getExpense(system: System, id: string): Expense | null {
  const rows = system.db
    .select()
    .from(expensesTable)
    .where(and(eq(expensesTable.id, id), isNull(expensesTable.deletedAt)))
    .limit(1)
    .all();

  if (rows.length === 0) {
    return null;
  }

  return decodeExpenseRecord(rows[0]);
}

function getExpenseOrThrow(system: System, id: string): Expense {
  const expense = getExpense(system, id);
  if (expense === null) {
    throw new Error("Expense not found");
  }
  return expense;
}

async function insertExpense(system: System, expense: Expense): Promise<void> {
  const row = encodeExpense(expense);
  await system.syncEngine.insert(expensesTable, expense.id, row);
}

async function updateExpense(system: System, id: string, params: Partial<ExpenseUpdateParams>): Promise<void> {
  await system.syncEngine.update(expensesTable, id, {
    title: params.title,
    payerName: params.payerName,
    splitExpense: params.splitExpense && JSON.stringify(params.splitExpense),
    date: params.date,
    receipt: params.receipt && JSON.stringify(params.receipt),
    updatedAt: new Date().toISOString(),
  });
}

async function deleteExpense(system: System, id: string): Promise<void> {
  const now = new Date().toISOString();

  await system.syncEngine.update(expensesTable, id, {
    updatedAt: now,
    deletedAt: now,
  });
}

function getGroupExpenses(system: System, groupId: string): Expense[] {
  const expenses = system.db
    .select()
    .from(expensesTable)
    .where(and(eq(expensesTable.groupId, groupId), isNull(expensesTable.deletedAt)))
    .orderBy(desc(expensesTable.date), desc(expensesTable.createdAt))
    .all();

  return expenses.map(decodeExpenseRecord);
}

function watchGroupExpenses(system: System, groupId: string, callback: (expenses: Expense[]) => void): () => void {
  return system.syncEngine.watchTable(expensesTable, () => {
    callback(getGroupExpenses(system, groupId));
  });
}

function watchExpense(system: System, id: string, callback: (expense: Expense | null) => void): () => void {
  return system.syncEngine.watchTable(expensesTable, () => {
    callback(getExpense(system, id));
  });
}

function decodeExpenseRecord(record: ExpenseRecord): Expense {
  const decodedReceipt = decodeReceipt(JSON.parse(record.receipt as string));
  const decodedSplitExpense = decodeSplitExpense(JSON.parse(record.splitExpense as string));

  return {
    id: record.id,
    groupId: record.groupId as string,
    kind: record.kind === "reimbursement" ? "reimbursement" : "expense",
    title: record.title as string,
    payerName: record.payerName as string,
    splitExpense: decodedSplitExpense,
    date: record.date,
    receipt: decodedReceipt,
    createdAt: new Date(record.createdAt as string),
    updatedAt: new Date(record.updatedAt as string),
    deletedAt: record.deletedAt ? new Date(record.deletedAt as string) : undefined,
  };
}

function decodeSplitExpense(decoded: SplitRecord): Expense["splitExpense"] {
  const total = Money.create({
    amount: decoded.total.amount,
    currency: decoded.total.currency,
    precision: decoded.total.precision,
  });

  const { members } = decoded;

  switch (decoded.type) {
    case "percentage":
      return { type: decoded.type, total, members, ratios: decoded.ratios };
    case "equal":
      return { type: decoded.type, total, members };
    case "amount":
      return {
        type: decoded.type,
        total,
        members,
        amounts: Object.entries(decoded.amounts).reduce(
          (acc, [member, amount]) => {
            acc[member] = Money.create({
              amount: amount.amount,
              currency: amount.currency,
              precision: amount.precision,
            });

            return acc;
          },
          {} as { [member: string]: Money },
        ),
      };
    case "receipt":
      return {
        type: decoded.type,
        total,
        members,
        receipt: decodeReceipt(decoded.receipt)!,
      };
  }
}

function decodeReceipt(decoded: ReceiptRecord | null): Receipt | null {
  if (decoded === null) {
    return null;
  }

  return {
    title: decoded.title,
    date: new Date(decoded.date),
    total: Money.create({
      amount: decoded.total.amount,
      currency: decoded.total.currency,
      precision: decoded.total.precision,
    }),
    items: decoded.items.map((item) => ({
      description: item.description,
      humanReadableDescription: item.humanReadableDescription,
      price: Money.create({
        amount: item.price.amount,
        currency: item.price.currency,
        precision: item.price.precision,
      }),
      paid_for: item.paid_for,
    })),
  };
}

export function encodeExpense(expense: Expense): ExpenseRecord {
  return {
    ...expense,
    splitExpense: JSON.stringify(expense.splitExpense),
    receipt: expense.receipt ? JSON.stringify(expense.receipt) : null,
    createdAt: expense.createdAt.toISOString(),
    updatedAt: expense.updatedAt.toISOString(),
    deletedAt: expense.deletedAt?.toISOString() ?? null,
  };
}

export const ExpensesRepository = {
  getExpense,
  watchExpense,
  getExpenseOrThrow,
  insertExpense,
  updateExpense,
  deleteExpense,

  getGroupExpenses,
  watchGroupExpenses,
};
