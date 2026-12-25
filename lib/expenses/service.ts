import { convertSplit } from "@/components/split-input";
import { getEffectiveAmounts } from "@/components/split-input/amount-split";
import { ExpensesRepository } from "@/lib/expenses/repository";
import type { System } from "@/lib/system";
import { generateId } from "@/lib/utils";
import { Money } from "@/lib/money";
import type { Expense, ExpenseCreateParams, ExpenseUpdateParams, Split } from "./types";
import { DisplayableError } from "@/lib/displayable-error";
import { i18n } from "@/lib/i18n";

const insertExpense = async (system: System, params: ExpenseCreateParams) => {
  validateExpenseParams(params);
  await ExpensesRepository.insertExpense(system, createExpense(params));
};

const updateExpense = async (system: System, original: Expense, params: ExpenseUpdateParams) => {
  validateExpenseParams(params);
  await ExpensesRepository.updateExpense(system, original.id, getChangedFields(original, params));
};

// Sending only what the user changed keeps what others changed in the meantime.
const getChangedFields = (original: ExpenseUpdateParams, params: ExpenseUpdateParams): Partial<ExpenseUpdateParams> =>
  Object.fromEntries(
    Object.entries(params).filter(([field, value]) => value !== original[field as keyof ExpenseUpdateParams]),
  );

const deleteExpense = async (system: System, id: string) => {
  await ExpensesRepository.deleteExpense(system, id);
};

const createExpense = (params: ExpenseCreateParams): Expense => {
  const now = new Date();

  return {
    ...params,
    id: generateId(),
    kind: "expense",
    createdAt: now,
    updatedAt: now,
    deletedAt: undefined,
  };
};

const validateExpenseParams = (params: ExpenseUpdateParams) => {
  if (params.title.length === 0) {
    throw new DisplayableError(i18n.t("validation.invalidTitle"), i18n.t("validation.enterTitle"));
  }

  if (params.payerName.length === 0) {
    throw new DisplayableError(i18n.t("validation.invalidMember"), i18n.t("validation.selectMember"));
  }

  const splitError = validateSplit(params.splitExpense);
  if (splitError) {
    throw new DisplayableError(i18n.t("validation.invalidSplit"), splitError);
  }
};

const validateSplit = (split: Split): string | undefined => {
  if (split.type === "percentage" && Object.values(split.ratios).every((ratio) => ratio === 0)) {
    return i18n.t("validation.enterPercentage");
  }

  const total = Object.values(getSplitAmounts(split)).reduce(
    (acc, curr) => Money.add(acc, curr),
    Money.create({ amount: 0, currency: split.total.currency }),
  );

  if (total.amount !== split.total.amount) {
    return i18n.t("validation.splitMismatch");
  }
};

const getSplitAmounts = (split: Split): Record<string, Money> => getEffectiveAmounts(convertSplit(split));

const getAmounts = (expense: Expense): Record<string, Money> => getSplitAmounts(expense.splitExpense);

export const ExpenseService = {
  insertExpense,
  updateExpense,
  deleteExpense,
  getAmounts,
};
