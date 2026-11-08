import ShowExpenseScreen from "@/app/protected/groups/[groupId]/expenses/[expenseId]/index";
import { ExpensesRepository } from "@/lib/expenses/repository";
import { system } from "@/lib/test-setup";
import { buildGroup, createExpense, createGroup } from "@/lib/test-factories";
import { renderRouter } from "@/lib/test-utils";
import { useActionSheet } from "@expo/react-native-action-sheet";
import { screen, userEvent } from "@testing-library/react-native";
import { Alert, type AlertButton, Text } from "react-native";

const group = buildGroup({ name: "Trip", members: ["Alice", "Bob"] });

const showActionSheetWithOptions = jest.fn();
jest.mocked(useActionSheet).mockReturnValue({ showActionSheetWithOptions });

const alert = jest.spyOn(Alert, "alert");

// Picks the menu option with this label.
const pickMenuOption = (label: string) =>
  showActionSheetWithOptions.mockImplementation(({ options }, callback) => callback(options.indexOf(label)));

// Answers the confirmation dialog by pressing the button with this text.
const answerAlert = (buttonText: string) =>
  alert.mockImplementation((_title, _message, buttons?: AlertButton[]) => {
    buttons?.find((button) => button.text === buttonText)?.onPress?.();
  });

afterEach(() => {
  alert.mockReset();
  showActionSheetWithOptions.mockReset();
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
    pickMenuOption("Delete");
    answerAlert("Delete");
    const user = userEvent.setup();
    await renderExpense(expense.id);

    await user.press(screen.getByLabelText("More actions"));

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
    pickMenuOption("Delete");
    answerAlert("Cancel");
    const user = userEvent.setup();
    await renderExpense(expense.id);

    await user.press(screen.getByLabelText("More actions"));

    expect(ExpensesRepository.getExpense(system, expense.id)).not.toBeNull();
  });
});
