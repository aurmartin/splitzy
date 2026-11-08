import { confirm } from "@/components/confirm";
import { useSnackBar } from "@/components/snack-bar";
import { useSystem } from "@/components/system-provider";
import { ExpenseService } from "@/lib/expenses";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";

// Asks for confirmation, then deletes the expense and leaves its screen.
const useDeleteExpense = (expenseId: string) => {
  const system = useSystem();
  const snackBar = useSnackBar();
  const { t } = useTranslation();

  return async () => {
    const confirmed = await confirm({
      title: t("expense.deleteTitle"),
      message: t("expense.deleteMessage"),
      confirmText: t("common.delete"),
      destructive: true,
    });

    if (!confirmed) {
      return;
    }

    try {
      await ExpenseService.deleteExpense(system, expenseId);
      router.back();
      snackBar.show(t("expense.deleted"), "success");
    } catch (error) {
      console.error("Delete expense error", error);
      snackBar.show(t("common.error"), "error");
    }
  };
};

export { useDeleteExpense };
