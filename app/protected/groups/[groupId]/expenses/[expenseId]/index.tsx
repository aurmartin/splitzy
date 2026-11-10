import { confirm } from "@/components/confirm";
import { Label } from "@/components/label";
import { ListGroup } from "@/components/list-group";
import { Screen } from "@/components/screen";
import { useSnackBar } from "@/components/snack-bar";
import { useSystem } from "@/components/system-provider";
import { Text } from "@/components/text";
import { HeaderActions } from "@/components/header-actions";
import { useDeleteExpense } from "@/components/use-delete-expense";
import { ExpenseService, ReimbursementService, useAmounts, useExpense } from "@/lib/expenses";
import type { Expense, Reimbursement } from "@/lib/expenses";
import { CalendarDate } from "@/lib/calendar-date";
import { formatDate, getDeviceLocale } from "@/lib/locale";
import { Money } from "@/lib/money";
import { useColors } from "@/lib/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

// A reimbursement cannot be edited: to fix one, delete it and settle again.
function ShowReimbursementScreen({ reimbursement }: { reimbursement: Reimbursement }) {
  const snackBar = useSnackBar();
  const system = useSystem();
  const { t } = useTranslation();

  const deleteReimbursement = async () => {
    try {
      await ExpenseService.deleteExpense(system, reimbursement.id);
      router.back();
      snackBar.show(t("reimbursement.deleted"), "success");
    } catch (error) {
      console.error("Delete reimbursement error", error);
      snackBar.show(t("common.error"), "error");
    }
  };

  const handleDelete = async () => {
    const confirmed = await confirm({
      title: t("reimbursement.deleteTitle"),
      message: t("reimbursement.deleteMessage"),
      confirmText: t("common.delete"),
      destructive: true,
    });

    if (confirmed) {
      await deleteReimbursement();
    }
  };

  return (
    <Screen>
      <HeaderActions
        actions={[
          {
            label: t("common.delete"),
            icon: "delete",
            destructive: true,
            onPress: handleDelete,
          },
        ]}
      />

      <Text type="headlineMedium" style={{ marginBottom: 16 }}>
        {t("reimbursement.title", {
          amount: Money.format(reimbursement.splitExpense.total, getDeviceLocale().languageTag),
        })}
      </Text>

      <Text style={{ marginBottom: 16 }}>
        {t("reimbursement.summaryOn", {
          payer: reimbursement.payerName,
          recipient: ReimbursementService.getRecipient(reimbursement),
          date: formatDate(CalendarDate.toDate(reimbursement.date)),
        })}
      </Text>
    </Screen>
  );
}

type ShowExpenseScreenProps = {
  groupId: string;
  expense: Expense;
};

function ShowExpenseScreen({ groupId, expense }: ShowExpenseScreenProps) {
  const amounts = useAmounts(expense);
  const handleDelete = useDeleteExpense(expense.id);
  const { t } = useTranslation();
  const colors = useColors();

  const handleEdit = () => {
    router.replace(`/protected/groups/${groupId}/expenses/${expense.id}/edit`);
  };

  return (
    <Screen>
      <HeaderActions
        actions={[
          { menu: [{ label: t("common.delete"), icon: "delete", destructive: true, onPress: handleDelete }] },
          { label: t("expense.edit"), icon: "edit", onPress: handleEdit },
        ]}
      />

      <Text type="headlineMedium" style={{ marginBottom: 16 }}>
        {expense.title} {Money.format(expense.splitExpense.total, getDeviceLocale().languageTag)}
      </Text>

      <Text style={{ marginBottom: 16 }}>
        {t("expense.paidByOn", { payer: expense.payerName, date: formatDate(CalendarDate.toDate(expense.date)) })}
      </Text>

      <ScrollView showsVerticalScrollIndicator={false} alwaysBounceVertical={false}>
        <Label>{t("expense.split")}</Label>
        <ListGroup style={{ marginBottom: 16 }}>
          {Object.entries(amounts).map(([name, amount]) => (
            <View key={name} style={{ justifyContent: "space-between" }}>
              <Text key={name}>{name}</Text>
              <Text>{Money.format(amount, getDeviceLocale().languageTag)}</Text>
            </View>
          ))}
        </ListGroup>

        {expense.receipt && (
          <>
            <Label>{t("expense.receipt")}</Label>
            <ListGroup itemHeight={70}>
              {expense.receipt.items.map((item) => (
                <View key={item.description}>
                  <View style={{ gap: 4, flex: 1, marginRight: 16 }}>
                    <Text style={{ flexShrink: 1 }} numberOfLines={1} ellipsizeMode="middle">
                      {item.humanReadableDescription}
                    </Text>
                    <Text type="bodyMedium" style={{ color: colors.secondaryLabel }}>
                      {item.description}
                    </Text>
                  </View>

                  <Text>{Money.format(item.price, getDeviceLocale().languageTag)}</Text>
                </View>
              ))}
            </ListGroup>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

export default function ShowExpenseRoute() {
  const { expenseId, groupId }: { expenseId: string; groupId: string } = useLocalSearchParams();

  const expense = useExpense(expenseId);

  if (!expense) {
    return null;
  }

  if (ReimbursementService.isReimbursement(expense)) {
    return <ShowReimbursementScreen reimbursement={expense} />;
  }

  return <ShowExpenseScreen groupId={groupId} expense={expense} />;
}
