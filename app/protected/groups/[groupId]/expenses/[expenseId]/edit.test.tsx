import EditExpenseScreen from "@/app/protected/groups/[groupId]/expenses/[expenseId]/edit";
import { ExpensesRepository, encodeExpense } from "@/lib/expenses/repository";
import { getGroupRow } from "@/lib/groups";
import { system } from "@/test/system-setup";
import { buildEqualSplit, buildExpenseRecord, buildGroup, createExpense, createGroup } from "@/test/factories";
import { pressHeaderButton } from "@/test/header";
import { renderRouter } from "@/test/test-utils";
import { act, fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";
import { useActionSheet } from "@expo/react-native-action-sheet";

jest.mocked(useActionSheet).mockReturnValue({ showActionSheetWithOptions: jest.fn() });

const renderEdit = async () => {
  const group = createGroup(system, { members: ["Alice", "Bob", "Charlie"] }, { me: "Alice" });
  const expense = createExpense(system, group, {
    title: "Dinner",
    date: "2025-12-24",
    splitExpense: buildEqualSplit(group, 3000, ["Alice", "Bob"]),
  });

  await renderRouter({ "/protected/groups/[groupId]/expenses/[expenseId]/edit": () => <EditExpenseScreen /> }, system, {
    initialUrl: `/protected/groups/${group.id}/expenses/${expense.id}/edit`,
  });

  return expense;
};

describe("EditExpenseScreen", () => {
  it("should fill the form with the expense", async () => {
    await renderEdit();

    expect(screen.getByTestId("amount-input")).toHaveDisplayValue("30");
    expect(screen.getByLabelText("Title")).toHaveDisplayValue("Dinner");
    expect(screen.getByTestId("date-input")).toHaveProp("value", new Date(2025, 11, 24).toDateString());
  });

  it("should keep the excluded members and the date", async () => {
    const user = userEvent.setup();
    const expense = await renderEdit();

    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Christmas dinner");
    await user.clear(screen.getByTestId("amount-input"));
    await user.type(screen.getByTestId("amount-input"), "45");
    await pressHeaderButton("Save");

    await waitFor(() => {
      const updated = ExpensesRepository.getExpenseOrThrow(system, expense.id);

      expect(updated.title).toBe("Christmas dinner");
      expect(updated.splitExpense.total.amount).toBe(4500);
      expect(updated.splitExpense.members).toEqual(["Alice", "Bob"]);
      expect(updated.date).toBe("2025-12-24");
    });
  });

  it("keeps what the user typed when a sync brings another expense", async () => {
    const expense = await renderEdit();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Christmas dinner");

    jest.mocked(system.supabaseConnector.pullChanges).mockResolvedValueOnce({
      data: {
        cursor: "1",
        systemIdentifier: "1",
        groups: [],
        expenses: [buildExpenseRecord(buildGroup({ id: expense.groupId }))],
      },
      error: null,
    });
    await act(() => system.syncEngine.sync());

    expect(ExpensesRepository.getGroupExpenses(system, expense.groupId)).toHaveLength(2);
    expect(screen.getByLabelText("Title")).toHaveDisplayValue("Christmas dinner");
  });

  it("keeps the amount another member changed while the user edits the title", async () => {
    const expense = await renderEdit();
    const group = getGroupRow(system, expense.groupId)!;
    const splitExpense = buildEqualSplit(group, 8000);
    jest.mocked(system.supabaseConnector.pullChanges).mockResolvedValueOnce({
      data: { cursor: "1", systemIdentifier: "1", groups: [], expenses: [encodeExpense({ ...expense, splitExpense })] },
      error: null,
    });
    await act(() => system.syncEngine.sync());

    await fireEvent.changeText(screen.getByLabelText("Title"), "Christmas dinner");
    await pressHeaderButton("Save");

    expect(ExpensesRepository.getExpense(system, expense.id)).toMatchObject({
      title: "Christmas dinner",
      splitExpense,
    });
  });

  it("should change the date", async () => {
    const expense = await renderEdit();

    await fireEvent(screen.getByTestId("date-input"), "valueChange", {}, new Date(2026, 0, 2));
    await pressHeaderButton("Save");

    await waitFor(() => {
      expect(ExpensesRepository.getExpenseOrThrow(system, expense.id).date).toBe("2026-01-02");
    });
  });
});
