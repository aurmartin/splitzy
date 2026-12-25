import { DismissTo } from "@/components/dismiss-to";
import { ExpenseForm } from "@/components/expense-form";
import type { ExpenseFormFields } from "@/components/expense-form";
import { Screen } from "@/components/screen";
import { useSnackBar } from "@/components/snack-bar";
import { useSystem } from "@/components/system-provider";
import { ExpenseService } from "@/lib/expenses";
import type { Group } from "@/lib/groups";
import { useGroup } from "@/lib/groups";
import { DisplayableError } from "@/lib/displayable-error";
import { router, useLocalSearchParams, useNavigation } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";

const NewExpenseForm = (props: { group: Group; scan: boolean }) => {
  const { group, scan } = props;

  const snackBar = useSnackBar();
  const system = useSystem();
  const { t } = useTranslation();

  const onSubmit = async (fields: ExpenseFormFields) => {
    try {
      const params = {
        ...fields,
        groupId: group.id,
      };

      await ExpenseService.insertExpense(system, params);

      snackBar.show(t("expense.created"), "success");

      router.back();
    } catch (error) {
      if (error instanceof DisplayableError) {
        snackBar.show(error.message, "error");
      } else {
        snackBar.show(t("common.error"), "error");
      }
    }
  };

  return <ExpenseForm group={group} onSubmit={onSubmit} scanOnMount={scan} />;
};

export default function NewExpenseScreen() {
  const { groupId, scan }: { groupId: string; scan?: string } = useLocalSearchParams();
  const group = useGroup(groupId);
  const navigation = useNavigation();

  React.useEffect(() => {
    if (scan) navigation.setParams({ scan: undefined } as never);
  }, [navigation, scan]);

  if (!group) {
    return <DismissTo href="/protected" />;
  }

  return (
    <Screen>
      <NewExpenseForm group={group} scan={scan === "1"} />
    </Screen>
  );
}
