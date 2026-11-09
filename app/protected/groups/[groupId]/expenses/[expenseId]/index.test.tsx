import ShowExpenseScreen from "@/app/protected/groups/[groupId]/expenses/[expenseId]/index";
import { ExpensesRepository } from "@/lib/expenses/repository";
import { system } from "@/test/system-setup";
import { buildGroup, createExpense, createGroup } from "@/test/factories";
import { pressHeaderMenuItem } from "@/test/header";
import { renderRouter } from "@/test/test-utils";
import { Alert, Text } from "react-native";
import type { AlertButton } from "react-native";

const group = buildGroup({ name: "Trip", members: ["Alice", "Bob"] });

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

const renderExpense = (expenseId: string) =>
  renderRouter(
    {
      "/protected/groups/[groupId]/index": () => <Text>Group screen</Text>,
      "/protected/groups/[groupId]/expenses/[expenseId]/index": () => <ShowExpenseScreen />,
    },
    system,
    { initialUrl: `/protected/groups/${group.id}/expenses/${expenseId}` },
  );

describe("ShowExpenseScreen", () => {
  it("deletes the expense from the menu once confirmed", async () => {
    const expense = createExpense(system, group);
    answerAlert("Delete");
    await renderExpense(expense.id);

    await pressHeaderMenuItem("Delete");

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

    await pressHeaderMenuItem("Delete");

    expect(ExpensesRepository.getExpense(system, expense.id)).not.toBeNull();
  });
});
