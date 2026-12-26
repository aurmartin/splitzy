import { DismissTo } from "@/components/dismiss-to";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { FAB } from "@/components/fab";
import { Screen } from "@/components/screen";
import { SetMe } from "@/components/set-me";
import { useSnackBar } from "@/components/snack-bar";
import { useSystem } from "@/components/system-provider";
import { Text } from "@/components/text";
import { HeaderActions } from "@/components/header-actions";
import { useBalance } from "@/lib/balance";
import { getAbsoluteAmount, getAmountColor } from "@/lib/currency";
import { Env } from "@/lib/env";
import { ReimbursementService, useAmounts, useExpenses } from "@/lib/expenses";
import type { Reimbursement, Expense } from "@/lib/expenses";
import type { Group } from "@/lib/groups";
import { useGroup, useMe, getMe, setMe } from "@/lib/groups";
import { CalendarDate } from "@/lib/calendar-date";
import { formatDate, getDeviceLocale } from "@/lib/locale";
import { Money } from "@/lib/money";
import { useColors } from "@/lib/theme";
import { Ionicons } from "@expo/vector-icons";
import { router, Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { TFunction } from "i18next";
import React from "react";
import { useTranslation } from "react-i18next";
import { Platform, SectionList, Share, View } from "react-native";

type ExpenseSection = {
  title: string;
  data: Expense[];
};

const getSectionTitle = (date: CalendarDate, today: CalendarDate, yesterday: CalendarDate, t: TFunction): string => {
  if (date === today) {
    return t("group.today");
  } else if (date === yesterday) {
    return t("group.yesterday");
  } else {
    return formatDate(CalendarDate.toDate(date), {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }
};

const ReimbursementItem = (props: { group: Group; reimbursement: Reimbursement }) => {
  const { group, reimbursement } = props;
  const router = useRouter();
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <Card
      style={{ paddingVertical: 12 }}
      onPress={() => router.navigate(`/protected/groups/${group.id}/expenses/${reimbursement.id}`)}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Ionicons name="swap-horizontal" size={20} color={colors.secondaryLabel} aria-hidden />
        <Text style={{ flex: 1, color: colors.secondaryLabel }} numberOfLines={1}>
          {t("reimbursement.summary", {
            payer: reimbursement.payerName,
            recipient: ReimbursementService.getRecipient(reimbursement),
          })}
        </Text>
        <Text style={{ color: colors.secondaryLabel }}>
          {Money.format(reimbursement.splitExpense.total, getDeviceLocale().languageTag)}
        </Text>
      </View>
    </Card>
  );
};

const ExpenseSummary = (props: { expense: Expense; me: string }) => {
  const { expense, me } = props;
  const amounts = useAmounts(expense);
  const { t } = useTranslation();
  const colors = useColors();

  const payer = expense.payerName === me ? t("expense.you") : expense.payerName;
  const myShare = amounts[me];

  return (
    <Text style={{ color: colors.secondaryLabel }}>
      {myShare && !Money.isZero(myShare)
        ? t("expense.paidByWithShare", { payer, share: Money.format(myShare, getDeviceLocale().languageTag) })
        : t("expense.paidByLine", { payer })}
    </Text>
  );
};

const ExpenseItem = (props: { group: Group; expense: Expense; me: string }) => {
  const { group, expense, me } = props;
  const router = useRouter();

  if (ReimbursementService.isReimbursement(expense)) {
    return <ReimbursementItem group={group} reimbursement={expense} />;
  }

  return (
    <Card key={expense.id} onPress={() => router.navigate(`/protected/groups/${group.id}/expenses/${expense.id}`)}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <View>
          <Text type="title" style={{ marginBottom: 8 }}>
            {expense.title}
          </Text>
          <ExpenseSummary expense={expense} me={me} />
        </View>

        <Text>{Money.format(expense.splitExpense.total, getDeviceLocale().languageTag)}</Text>
      </View>
    </Card>
  );
};

const Expenses = React.memo(function Expenses(props: { group: Group }) {
  const { group } = props;
  const expenses = useExpenses(group.id);
  const me = useMe(group.id);
  const system = useSystem();
  const [refreshing, setRefreshing] = React.useState(false);
  const snackBar = useSnackBar();
  const { t } = useTranslation();

  const sections = React.useMemo(() => {
    const sections: Record<string, Expense[]> = {};
    const today = CalendarDate.today();
    const yesterday = CalendarDate.addDays(today, -1);

    expenses.forEach((expense) => {
      const formattedDate = getSectionTitle(expense.date, today, yesterday, t);

      if (!sections[formattedDate]) {
        sections[formattedDate] = [];
      }
      sections[formattedDate].push(expense);
    });

    return Object.entries(sections).map(([date, ids]) => ({
      title: date,
      data: ids,
    }));
  }, [expenses, t]);

  const renderItem = ({ item }: { item: Expense }) => <ExpenseItem group={group} expense={item} me={me} />;

  const renderSectionHeader = ({ section }: { section: ExpenseSection }) => (
    <Text style={{ fontWeight: "bold" }}>{section.title}</Text>
  );

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);

    try {
      await system.syncEngine.sync();
    } catch {
      snackBar.show(t("group.syncError"), "error");
    } finally {
      setRefreshing(false);
    }
  }, [system, snackBar, t]);

  return (
    <SectionList
      testID="expenses-list"
      contentContainerStyle={{ gap: 8 }}
      sections={sections}
      renderItem={renderItem}
      renderSectionHeader={renderSectionHeader}
      maxToRenderPerBatch={10}
      initialNumToRender={10}
      windowSize={10}
      onRefresh={onRefresh}
      refreshing={refreshing}
      style={{ borderRadius: 8 }}
      ListFooterComponent={<View style={{ height: 80 }} />}
      ListEmptyComponent={<Text>{t("group.noExpenses")}</Text>}
      showsVerticalScrollIndicator={false}
      stickySectionHeadersEnabled={false}
    />
  );
});

const BalanceDisplay = React.memo(function BalanceDisplay(props: { group: Group }) {
  const { group } = props;
  const balance = useBalance(group);
  const me = useMe(group.id);
  const { t } = useTranslation();
  const colors = useColors();

  const myBalance = balance[me];
  const message = myBalance.amount > 0 ? t("group.owed") : myBalance.amount < 0 ? t("group.owe") : t("group.settled");

  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: colors.surface,
        padding: 16,
        borderRadius: 10,
        marginBottom: 16,
      }}
    >
      <Text type="title">{message}</Text>
      {Money.isZero(myBalance) ? null : (
        <Text type="title" style={{ color: getAmountColor(myBalance, colors) }}>
          {Money.format(getAbsoluteAmount(myBalance), getDeviceLocale().languageTag)}
        </Text>
      )}
      <Button onPress={() => router.navigate(`/protected/groups/${group.id}/balance`)} style={{ marginTop: 8 }}>
        {t("group.reimbursements")}
      </Button>
    </View>
  );
});

const GroupScreen = React.memo(function GroupScreen() {
  const router = useRouter();
  const { groupId }: { groupId: string } = useLocalSearchParams();
  const group = useGroup(groupId);
  const system = useSystem();
  const { t } = useTranslation();
  const colors = useColors();
  const [me, setLocalMe] = React.useState(() => getMe(system, groupId));

  const selectMe = (member: string) => {
    setMe(system, groupId, member);
    setLocalMe(member);
  };

  const shareGroup = React.useCallback(() => {
    if (!group) {
      return;
    }

    const getLink = () => {
      switch (Env.APP_ENV) {
        case "development":
          return `https://splitzy.aurmartin.fr/dev/groups/${group.id}/import`;
        case "preview":
          return `https://splitzy.aurmartin.fr/preview/groups/${group.id}/import`;
        case "production":
          return `https://splitzy.aurmartin.fr/groups/${group.id}/import`;
      }
    };

    const link = getLink();

    Share.share({
      title: t("group.inviteTitle", { name: group.name }),
      message: t("group.inviteMessage", { name: group.name, link }),
    }).catch((error) => console.error("Share error", error));
  }, [group, t]);

  if (!group || group.deletedAt) {
    return <DismissTo href="/protected" />;
  }

  if (me === null || !group.members.includes(me)) {
    return <SetMe group={group} onSelect={selectMe} />;
  }

  return (
    <Screen style={{ paddingBottom: 0 }}>
      <Stack.Title>{group.name}</Stack.Title>
      <HeaderActions
        actions={[
          {
            label: t("group.share"),
            icon: "share",
            onPress: shareGroup,
          },
          {
            label: t("group.settings"),
            icon: "settings",
            onPress: () => router.navigate(`/protected/groups/${group.id}/settings`),
          },
        ]}
      />

      <BalanceDisplay group={group} />

      <Expenses group={group} />

      {Platform.OS === "ios" ? (
        <Stack.Toolbar placement="bottom">
          <Stack.Toolbar.Button
            icon="camera"
            onPress={() => router.navigate(`/protected/groups/${group.id}/new-expense?scan=1`)}
          >
            {t("group.scan")}
          </Stack.Toolbar.Button>
          <Stack.Toolbar.Spacer />
          <Stack.Toolbar.Button
            variant="prominent"
            tintColor={colors.accent}
            onPress={() => router.navigate(`/protected/groups/${group.id}/new-expense`)}
          >
            {t("group.addExpense")}
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : (
        <FAB
          onPress={() => router.navigate(`/protected/groups/${group.id}/new-expense`)}
          accessibilityLabel={t("group.addExpense")}
        >
          <Ionicons name="add-outline" size={24} color={colors.onAccent} />
        </FAB>
      )}
    </Screen>
  );
});

export default GroupScreen;
