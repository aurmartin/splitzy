import type { CalendarDate } from "@/lib/calendar-date";
import type { Money } from "@/lib/money";

type BaseSplit = {
  type: "percentage" | "amount" | "equal" | "receipt";
  total: Money;
  members: string[];
};

type PercentageSplit = {
  type: "percentage";
  ratios: { [member: string]: number };
} & BaseSplit;

type EqualSplit = {
  type: "equal";
} & BaseSplit;

type AmountSplit = {
  type: "amount";
  amounts: { [member: string]: Money };
} & BaseSplit;

type ReceiptSplit = {
  type: "receipt";
  receipt: Receipt;
} & BaseSplit;

type Split = PercentageSplit | EqualSplit | AmountSplit | ReceiptSplit;

type Receipt = {
  date: Date;
  total: Money;
  title: string;

  items: {
    description: string;
    humanReadableDescription: string;
    price: Money;
    paid_for: string[];
  }[];
};

type ExpenseKind = "expense" | "reimbursement";

type Expense = {
  id: string;
  groupId: string;
  kind: ExpenseKind;
  title: string;
  payerName: string;
  splitExpense: Split;
  date: CalendarDate;

  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | undefined;

  receipt: Receipt | null;
};

type ExpenseCreateParams = {
  groupId: Expense["groupId"];
  title: Expense["title"];
  payerName: Expense["payerName"];
  splitExpense: Expense["splitExpense"];
  date: Expense["date"];
  receipt: Expense["receipt"];
};

type ExpenseUpdateParams = {
  title: Expense["title"];
  payerName: Expense["payerName"];
  splitExpense: Expense["splitExpense"];
  date: Expense["date"];
  receipt: Expense["receipt"];
};

export type {
  Expense,
  ExpenseKind,
  ExpenseCreateParams,
  ExpenseUpdateParams,
  Receipt,
  Split,
  PercentageSplit,
  EqualSplit,
  AmountSplit,
  ReceiptSplit,
};
