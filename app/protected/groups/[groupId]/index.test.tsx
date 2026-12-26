import { CalendarDate } from "@/lib/calendar-date";
import GroupScreen from "@/app/protected/groups/[groupId]/index";
import { tables } from "@/lib/db/schema";
import { encodeGroup, getMe, removeMe, setMe } from "@/lib/groups";
import { formatDate } from "@/lib/locale";
import { system } from "@/test/system-setup";
import { buildExpenseRecord, buildGroup, createExpense, createGroup } from "@/test/factories";
import { getHeaderItemLabels, getHeaderTitle, pressHeaderButton } from "@/test/header";
import { getToolbarItemLabels, pressToolbarButton } from "@/test/toolbar";
import { renderRouter } from "@/test/test-utils";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { eq } from "drizzle-orm";
import { useLocalSearchParams } from "expo-router";
import { Platform, Share, Text } from "react-native";

const share = jest.spyOn(Share, "share").mockResolvedValue({
  action: "sharedAction",
  activityType: undefined,
});

const group = buildGroup({ id: "test-group-id" });

beforeEach(() => {
  createGroup(system, group, { me: "Alice" });
});

const routerContext = {
  "/protected/index": () => <Text>Group list</Text>,
  "/protected/groups/[groupId]/settings": () => <Text>Settings</Text>,
  "/protected/groups/[groupId]/index": () => <GroupScreen />,
  "/protected/groups/[groupId]/new-expense": function NewExpense() {
    const { scan } = useLocalSearchParams<{ scan?: string }>();
    return <Text>{scan === "1" ? "Scan receipt" : "New expense"}</Text>;
  },
  "/protected/groups/[groupId]/balance": () => <Text>Balance</Text>,
  "/protected/groups/[groupId]/expenses/[expenseId]": () => <Text>Expense</Text>,
};

const testGroupScreenUrl = "/protected/groups/test-group-id";

describe("GroupScreen", () => {
  it("should render correctly", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });
    expect(screen.toJSON()).toMatchSnapshot();
    expect(getHeaderTitle()).toBe(group.name);
    expect(getHeaderItemLabels().sort()).toEqual(["Group settings", "Share"]);
  });

  it("should ask who the user is, then show the group", async () => {
    removeMe(system, "test-group-id");
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });

    await userEvent.setup().press(screen.getByRole("button", { name: "Bob" }));

    screen.getByText("Reimbursements");
    expect(getMe(system, "test-group-id")).toBe("Bob");
  });

  it("should ask who the user is if me was removed from the members", async () => {
    setMe(system, "test-group-id", "Charlie");
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });
    screen.getByText("Tell us who you are in this group:");
  });

  it("should redirect to the group list if group is not found", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: "/protected/groups/not-found",
    });
    screen.getByText("Group list");
  });

  it("should redirect to the group list if group is deleted", async () => {
    await system.db
      .update(tables.groups)
      .set({ deletedAt: new Date().toISOString() })
      .where(eq(tables.groups.id, "test-group-id"));
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });
    screen.getByText("Group list");
  });

  it("should navigate to the group settings", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });
    await pressHeaderButton("Group settings");
    screen.getByText("Settings");
  });

  it("should show the new group name after a rename", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });

    await act(() =>
      system.syncEngine.update(tables.groups, "test-group-id", {
        name: "renamed group",
      }),
    );

    expect(getHeaderTitle()).toBe("renamed group");
  });

  it("should share the group", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });
    await pressHeaderButton("Share");
    expect(share).toHaveBeenCalledTimes(1);
  });

  it("should render expenses", async () => {
    const today = CalendarDate.today();
    const expense = createExpense(system, group, { date: today });
    createExpense(system, group, { date: CalendarDate.addDays(today, -1), createdAt: new Date() });

    const twoDaysAgo = CalendarDate.toDate(CalendarDate.addDays(today, -2));
    createExpense(system, group, { date: CalendarDate.addDays(today, -2) });

    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });

    screen.getAllByText(expense.title);
    screen.getAllByText("Paid by you · your share €5.00");
    screen.getByText("Today");
    screen.getByText("Yesterday");
    screen.getByText(
      formatDate(twoDaysAgo, {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
    );
  });

  it("should show the expense actions in the bottom toolbar", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });
    expect(getToolbarItemLabels()).toEqual(["Scan", "Add expense"]);
    expect(screen.queryByTestId("fab-button")).toBeNull();
  });

  it("should navigate to new expense", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });
    await pressToolbarButton("Add expense");
    screen.getByText("New expense");
  });

  it("should open the new expense on the receipt scan", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });
    await pressToolbarButton("Scan");
    screen.getByText("Scan receipt");
  });

  it("should keep the floating button on Android", async () => {
    const platform = jest.replaceProperty(Platform, "OS", "android");
    try {
      await renderRouter(routerContext, system, {
        initialUrl: testGroupScreenUrl,
      });

      expect(getToolbarItemLabels()).toEqual([]);
      await fireEvent.press(screen.getByTestId("fab-button"));
      screen.getByText("New expense");
    } finally {
      platform.restore();
    }
  });

  it("should navigate to expense", async () => {
    const user = userEvent.setup();
    const expense = createExpense(system, group);
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });

    await user.press(screen.getByText(expense.title));

    screen.getByText("Expense");
  });

  it("should navigate to balance", async () => {
    const user = userEvent.setup();
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });

    await user.press(screen.getByText("Reimbursements"));

    screen.getByText("Balance");
  });

  it("should refresh expenses", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: testGroupScreenUrl,
    });
    screen.getByText("No expenses");

    const expense = buildExpenseRecord(group);
    jest.mocked(system.supabaseConnector.pullChanges).mockResolvedValueOnce({
      data: { cursor: "1", systemIdentifier: "1", groups: [encodeGroup(group)], expenses: [expense] },
      error: null,
    });
    jest
      .mocked(system.supabaseConnector.selectVisibleGroupIds)
      .mockResolvedValueOnce({ data: [group.id], error: null });

    await fireEvent(screen.getByTestId("expenses-list"), "onRefresh");

    await screen.findByText(expense.title);
  });
});
