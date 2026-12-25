import { DismissTo } from "@/components/dismiss-to";
import { Button } from "@/components/button";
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
import { ScrollView, StyleSheet, View } from "react-native";
import type { ViewStyle } from "react-native";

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

type ShareRow = {
  name: string;
  share: Money;
  ratio: number | null;
  isPayer: boolean;
  balance: Money | null;
};

const getShareRows = (expense: Expense, amounts: Record<string, Money>): ShareRow[] => {
  const split = expense.splitExpense;
  const ratioTotal =
    split.type === "percentage" ? Object.values(split.ratios).reduce((sum, ratio) => sum + ratio, 0) : 0;

  const toRow = (name: string, share: Money): ShareRow => {
    const isPayer = name === expense.payerName;
    const balance = isPayer ? Money.subtract(split.total, share) : null;

    return {
      name,
      share,
      ratio: split.type === "percentage" && ratioTotal > 0 ? (split.ratios[name] ?? 0) / ratioTotal : null,
      isPayer,
      balance: balance && !Money.isZero(balance) ? balance : null,
    };
  };

  const rows = Object.entries(amounts).map(([name, share]) => toRow(name, share));
  const zero = Money.create({ amount: 0, currency: split.total.currency, precision: split.total.precision });
  const payerRow = rows.find((row) => row.isPayer) ?? { ...toRow(expense.payerName, zero), ratio: null };

  return [payerRow, ...rows.filter((row) => !row.isPayer)];
};

const formatPercent = (ratio: number, locale: string) =>
  ratio.toLocaleString(locale, { style: "percent", maximumFractionDigits: 1 });

const isEdited = (expense: Expense) => expense.updatedAt.getTime() - expense.createdAt.getTime() > 0;

type ShareRowViewProps = {
  row: ShareRow;
  details: string[];
  locale: string;
  style?: ViewStyle;
};

function ShareRowView({ row, details, locale, style }: ShareRowViewProps) {
  const colors = useColors();
  const { balance } = row;

  return (
    <View style={[style, styles.shareRow]}>
      <View style={[styles.avatar, { backgroundColor: colors.fill }]}>
        <Text type="titleSmall" style={{ color: colors.secondaryLabel }}>
          {[...row.name][0]?.toUpperCase()}
        </Text>
      </View>

      <View style={{ flex: 1 }}>
        <Text numberOfLines={1}>{row.name}</Text>
        {details.length > 0 && (
          <Text type="bodyMedium" style={{ color: colors.secondaryLabel }}>
            {details.join(" · ")}
          </Text>
        )}
      </View>

      <View style={{ alignItems: "flex-end" }}>
        <Text style={styles.amount}>{Money.format(row.share, locale)}</Text>
        {balance && (
          <Text
            type="bodyMedium"
            style={[styles.amount, { color: balance.amount > 0 ? colors.positive : colors.negative }]}
          >
            {balance.amount > 0 ? "+" : ""}
            {Money.format(balance, locale)}
          </Text>
        )}
      </View>
    </View>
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
  const locale = getDeviceLocale().languageTag;
  const total = expense.splitExpense.total;
  const rows = getShareRows(expense, amounts);

  const handleEdit = () => {
    router.replace(`/protected/groups/${groupId}/expenses/${expense.id}/edit`);
  };

  const getDetails = (row: ShareRow) => [
    ...(row.isPayer ? [t("expense.paidAmount", { amount: Money.format(total, locale) })] : []),
    ...(row.ratio !== null ? [formatPercent(row.ratio, locale)] : []),
  ];

  const shortDate = (date: Date) => formatDate(date, { day: "numeric", month: "short", year: "numeric" });

  return (
    <Screen style={{ paddingVertical: 0 }}>
      <HeaderActions actions={[{ label: t("expense.edit"), icon: "edit", onPress: handleEdit }]} />

      <ScrollView
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        contentContainerStyle={{ paddingVertical: 8 }}
      >
        <View style={styles.hero}>
          <Text style={{ color: colors.secondaryLabel, textAlign: "center" }}>{expense.title}</Text>
          <Text type="display" style={styles.total} adjustsFontSizeToFit numberOfLines={1}>
            {Money.format(total, locale)}
          </Text>
          <Text type="bodyMedium" style={{ color: colors.secondaryLabel, textAlign: "center" }}>
            {t("expense.paidByOn", {
              payer: expense.payerName,
              date: formatDate(CalendarDate.toDate(expense.date), {
                weekday: "short",
                day: "numeric",
                month: "short",
                year: "numeric",
              }),
            })}
          </Text>
        </View>

        <Label>
          {t("expense.split")} · {t(`expense.splitMode.${expense.splitExpense.type}`)}
        </Label>
        <ListGroup style={{ marginBottom: 16 }} itemHeight="auto">
          {rows.map((row) => (
            <ShareRowView key={row.name} row={row} details={getDetails(row)} locale={locale} />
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

                  <Text>{Money.format(item.price, locale)}</Text>
                </View>
              ))}
            </ListGroup>
          </>
        )}

        <Text type="bodySmall" style={[styles.footer, { color: colors.secondaryLabel }]}>
          {isEdited(expense)
            ? t("expense.addedAndEditedOn", {
                added: shortDate(expense.createdAt),
                edited: shortDate(expense.updatedAt),
              })
            : t("expense.addedOn", { date: shortDate(expense.createdAt) })}
        </Text>

        <Button type="destructive" style={styles.deleteButton} onPress={handleDelete}>
          {t("expense.delete")}
        </Button>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: "center",
    gap: 4,
    paddingTop: 8,
    paddingBottom: 24,
    paddingHorizontal: 16,
  },
  total: {
    fontSize: 44,
    lineHeight: 52,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  shareRow: {
    gap: 12,
    minHeight: 48,
    paddingVertical: 8,
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  amount: {
    fontVariant: ["tabular-nums"],
  },
  footer: {
    textAlign: "center",
    marginTop: 8,
    marginBottom: 16,
  },
  deleteButton: {
    borderRadius: 8,
    height: 48,
  },
});

export default function ShowExpenseRoute() {
  const { expenseId, groupId }: { expenseId: string; groupId: string } = useLocalSearchParams();

  const expense = useExpense(expenseId);

  if (!expense) {
    return <DismissTo href={`/protected/groups/${groupId}`} />;
  }

  if (ReimbursementService.isReimbursement(expense)) {
    return <ShowReimbursementScreen reimbursement={expense} />;
  }

  return <ShowExpenseScreen groupId={groupId} expense={expense} />;
}
