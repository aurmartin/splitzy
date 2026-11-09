import { ExpenseForm } from "@/components/expense-form";
import type { ExpenseFormFields } from "@/components/expense-form";
import { Screen } from "@/components/screen";
import { useSnackBar } from "@/components/snack-bar";
import { useSystem } from "@/components/system-provider";
import { useDeleteExpense } from "@/components/use-delete-expense";
import { DisplayableError } from "@/lib/displayable-error";
import { ExpenseService, ReimbursementService, useExpense } from "@/lib/expenses";
import type { Expense } from "@/lib/expenses";
import type { Group } from "@/lib/groups";
import { useGroup } from "@/lib/groups";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

const EditExpenseForm = (props: { group: Group; expense: Expense }) => {
  const { group, expense } = props;

  const snackBar = useSnackBar();
  const system = useSystem();
  const { t } = useTranslation();
  const handleDelete = useDeleteExpense(expense.id);

  const onSubmit = async (fields: ExpenseFormFields) => {
    try {
      const params = {
        ...fields,
        groupId: group.id,
      };

      await ExpenseService.updateExpense(system, expense.id, params);

      snackBar.show(t("expense.updated"), "success");

      router.back();
    } catch (error) {
      console.error(error);
      if (error instanceof DisplayableError) {
        snackBar.show(error.message, "error");
      } else {
        snackBar.show(t("common.error"), "error");
      }
    }
  };

  return <ExpenseForm group={group} expense={expense} onSubmit={onSubmit} onDelete={handleDelete} />;
};

export default function EditExpenseScreen() {
  const { groupId, expenseId }: { groupId: string; expenseId: string } = useLocalSearchParams();

  const group = useGroup(groupId);
  const expense = useExpense(expenseId);

  if (!group) {
    throw new Error("Group not found");
  }

  if (!expense) {
    return null;
  }

  // Reimbursements cannot be edited.
  if (ReimbursementService.isReimbursement(expense)) {
    return <Redirect href={`/protected/groups/${groupId}/expenses/${expenseId}`} />;
  }

  return (
    <Screen>
      <EditExpenseForm group={group} expense={expense} />
    </Screen>
  );
}
