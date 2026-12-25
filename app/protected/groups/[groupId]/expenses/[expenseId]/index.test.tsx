import ShowExpenseScreen from "@/app/protected/groups/[groupId]/expenses/[expenseId]/index";
import { ExpensesRepository } from "@/lib/expenses/repository";
import { system } from "@/test/system-setup";
import { Money } from "@/lib/money";
import {
  buildEqualSplit,
  buildGroup,
  buildPercentageSplit,
  buildReceipt,
  createExpense,
  createGroup,
} from "@/test/factories";
import { getHeaderItemLabels } from "@/test/header";
import { act, fireEvent, renderRouter, screen } from "@/test/test-utils";
import { router } from "expo-router";
import { Alert, Text } from "react-native";
import type { AlertButton } from "react-native";

const group = buildGroup({ name: "Trip", members: ["Alice", "Bob", "Charlie"] });

const alert = jest.spyOn(Alert, "alert");

// Answers the confirmation dialog by pressing the button with this text.
const answerAlert = (buttonText: string) =>
  alert.mockImplementation((_title, _message, buttons?: AlertButton[]) => {
    buttons?.find((button) => button.text === buttonText)?.onPress?.();
  });

afterEach(() => {
  alert.mockReset();
});

beforeEach(() => {
  createGroup(system, group, { me: "Alice" });
});

const renderExpense = (expenseId: string, initialUrl = `/protected/groups/${group.id}/expenses/${expenseId}`) =>
  renderRouter(
    {
      "/protected/index": () => <Text>Group list</Text>,
      "/protected/groups/[groupId]/index": () => <Text>Group screen</Text>,
      "/protected/groups/[groupId]/expenses/[expenseId]/index": () => <ShowExpenseScreen />,
    },
    system,
    { initialUrl },
  );

const getMemberNames = () =>
  screen.getAllByText(/^(Alice|Bob|Charlie|Dana)$/).map((node) => node.props.children as string);

const pressDelete = async () => {
  await act(async () => {
    await fireEvent.press(screen.getByText("Delete expense"));
  });
};

describe("ShowExpenseScreen", () => {
  it("shows the total, the title and who paid", async () => {
    const expense = createExpense(system, group, { title: "Dinner", payerName: "Bob" });
    await renderExpense(expense.id);

    expect(screen.getByText("€10.00")).toBeOnTheScreen();
    expect(screen.getByText("Dinner")).toBeOnTheScreen();
    expect(screen.getByText(/^Paid by Bob · /)).toBeOnTheScreen();
    expect(getHeaderItemLabels()).toEqual(["Edit"]);
  });

  it("lists the payer first, with what they paid and what they're owed", async () => {
    const expense = createExpense(system, group, { payerName: "Bob", splitExpense: buildEqualSplit(group, 900) });
    await renderExpense(expense.id);

    expect(screen.getByText("Split · equal shares")).toBeOnTheScreen();
    expect(getMemberNames()).toEqual(["Bob", "Alice", "Charlie"]);
    expect(screen.getByText("paid €9.00")).toBeOnTheScreen();
    expect(screen.getByText("+€6.00")).toBeOnTheScreen();
    expect(screen.getAllByText("€3.00")).toHaveLength(3);
  });

  it("shows the payer even when they're not part of the split", async () => {
    const expense = createExpense(system, group, {
      payerName: "Charlie",
      splitExpense: buildEqualSplit(group, 1000, ["Alice", "Bob"]),
    });
    await renderExpense(expense.id);

    expect(getMemberNames()).toEqual(["Charlie", "Alice", "Bob"]);
    expect(screen.getByText("€0.00")).toBeOnTheScreen();
    expect(screen.getByText("+€10.00")).toBeOnTheScreen();
  });

  it("hides what the payer is owed when they're the only member of the split", async () => {
    const expense = createExpense(system, group, {
      payerName: "Alice",
      splitExpense: buildEqualSplit(group, 1000, ["Alice"]),
    });
    await renderExpense(expense.id);

    expect(screen.queryByText(/^\+/)).not.toBeOnTheScreen();
  });

  it("shows each member's percentage in a percentage split", async () => {
    const expense = createExpense(system, group, {
      payerName: "Alice",
      splitExpense: buildPercentageSplit(group, { Alice: 50, Bob: 30, Charlie: 20 }),
    });
    await renderExpense(expense.id);

    expect(screen.getByText("Split · percentages")).toBeOnTheScreen();
    expect(screen.getByText("paid €10.00 · 50%")).toBeOnTheScreen();
    expect(screen.getByText("30%")).toBeOnTheScreen();
    expect(screen.getByText("20%")).toBeOnTheScreen();
  });

  it("shows a negative balance when the payer's share is more than the total", async () => {
    const expense = createExpense(system, group, {
      payerName: "Alice",
      splitExpense: {
        type: "receipt",
        total: Money.create({ amount: 1500, currency: "EUR" }),
        members: ["Alice", "Bob"],
        receipt: buildReceipt(group),
      },
    });
    await renderExpense(expense.id);

    expect(screen.getByText("€20.00")).toBeOnTheScreen();
    expect(screen.getByText("-€5.00")).toBeOnTheScreen();
    expect(screen.queryByText(/^\+/)).not.toBeOnTheScreen();
  });

  it("uses the whole first character as the initial", async () => {
    const expense = createExpense(system, group, {
      payerName: "🙂Dana",
      splitExpense: buildEqualSplit(group, 1000, ["🙂Dana"]),
    });
    await renderExpense(expense.id);

    expect(screen.getByText("🙂")).toBeOnTheScreen();
  });

  it("computes percentages over all the ratios, like the amounts", async () => {
    const expense = createExpense(system, group, {
      payerName: "Alice",
      splitExpense: {
        ...buildPercentageSplit(group, { Alice: 50, Bob: 30, Charlie: 20 }),
        members: ["Alice", "Bob"],
      },
    });
    await renderExpense(expense.id);

    expect(screen.getByText("paid €10.00 · 50%")).toBeOnTheScreen();
    expect(screen.getByText("30%")).toBeOnTheScreen();
    expect(screen.getByText("€3.00")).toBeOnTheScreen();
  });

  it("shows when the expense was added", async () => {
    const expense = createExpense(system, group, {
      createdAt: new Date("2026-01-01T12:00:00Z"),
      updatedAt: new Date("2026-01-01T12:00:00Z"),
    });
    await renderExpense(expense.id);

    expect(screen.getByText("Added on Jan 1, 2026")).toBeOnTheScreen();
  });

  it("shows when the expense was last edited", async () => {
    const expense = createExpense(system, group, {
      createdAt: new Date("2026-01-01T12:00:00Z"),
      updatedAt: new Date("2026-01-03T12:00:00Z"),
    });
    await renderExpense(expense.id);

    expect(screen.getByText("Added on Jan 1, 2026 · edited on Jan 3, 2026")).toBeOnTheScreen();
  });

  it("goes back to the group when the expense is deleted elsewhere", async () => {
    const expense = createExpense(system, group);
    await renderExpense(expense.id, "/protected");
    await act(() => router.push(`/protected/groups/${group.id}`));
    await act(() => router.push(`/protected/groups/${group.id}/expenses/${expense.id}`));

    await act(() => ExpensesRepository.deleteExpense(system, expense.id));
    expect(screen).toHavePathname(`/protected/groups/${group.id}`);

    await act(() => router.back());
    expect(screen).toHavePathname("/protected");
  });

  it("deletes the expense once confirmed", async () => {
    const expense = createExpense(system, group);
    answerAlert("Delete");
    await renderExpense(expense.id);

    await pressDelete();

    expect(alert).toHaveBeenCalledWith(
      "Delete this expense?",
      "The balance will be recalculated.",
      expect.anything(),
      expect.anything(),
    );
    expect(ExpensesRepository.getExpense(system, expense.id)).toBeNull();
  });

  it("keeps the expense when the deletion is cancelled", async () => {
    const expense = createExpense(system, group);
    answerAlert("Cancel");
    await renderExpense(expense.id);

    await pressDelete();

    expect(ExpensesRepository.getExpense(system, expense.id)).not.toBeNull();
  });
});
