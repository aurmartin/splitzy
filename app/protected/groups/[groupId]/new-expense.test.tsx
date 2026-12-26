import NewExpenseScreen from "@/app/protected/groups/[groupId]/new-expense";
import { acceptReceiptSharing, confirmReceiptSharing } from "@/components/confirm-receipt-sharing";
import { authStorageTable, tables } from "@/lib/db/schema";
import { system } from "@/test/system-setup";
import { buildGroup, buildReceipt, createGroup } from "@/test/factories";
import { pressHeaderButton } from "@/test/header";
import { renderRouter } from "@/test/test-utils";
import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";
import { CalendarDate } from "@/lib/calendar-date";
import { DisplayableError } from "@/lib/displayable-error";
import { useActionSheet } from "@expo/react-native-action-sheet";
import { eq } from "drizzle-orm";
import { Money } from "@/lib/money";
import { ServerConnector } from "@/lib/server-connector";
import * as ImagePicker from "expo-image-picker";
import { Alert, Text } from "react-native";
import type { AlertButton } from "react-native";

const showActionSheetWithOptions = jest.fn();
jest.mocked(useActionSheet).mockReturnValue({
  showActionSheetWithOptions,
});

beforeEach(() => {
  createGroup(system, { id: "test-group-id" }, { me: "Alice" });
  acceptReceiptSharing(system);
});

afterEach(() => {
  jest.useRealTimers();
});

const routerContext = {
  "/protected/index": () => <Text>Group list</Text>,
  "/protected/groups/[groupId]/new-expense": () => <NewExpenseScreen />,
};

const newExpenseScreenUrl = "/protected/groups/test-group-id/new-expense";

describe("NewExpenseScreen", () => {
  it("should render correctly", async () => {
    jest.useFakeTimers({
      now: new Date(2026, 0, 15, 12),
      doNotFake: ["setTimeout", "setInterval", "setImmediate", "nextTick", "queueMicrotask"],
    });

    await renderRouter(routerContext, system, {
      initialUrl: newExpenseScreenUrl,
    });
    expect(screen.toJSON()).toMatchSnapshot();
  });

  it("should create an expense", async () => {
    const user = userEvent.setup();

    await renderRouter(routerContext, system, {
      initialUrl: newExpenseScreenUrl,
    });

    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Test expense");
    await user.type(screen.getByTestId("amount-input"), "100");
    await user.press(screen.getByRole("button", { name: /Alice/ }));
    await pressHeaderButton("Save");

    await waitFor(async () => {
      const expenses = await system.db
        .select()
        .from(tables.expenses)
        .where(eq(tables.expenses.groupId, "test-group-id"));

      expect(expenses).toHaveLength(1);
      expect(expenses[0].title).toBe("Test expense");
      expect(expenses[0].payerName).toBe("Alice");
      expect(expenses[0].date).toBe(CalendarDate.today());
    });
  });

  it("should save the chosen date", async () => {
    const user = userEvent.setup();

    await renderRouter(routerContext, system, {
      initialUrl: newExpenseScreenUrl,
    });

    await user.type(screen.getByTestId("amount-input"), "12");
    await user.type(screen.getByLabelText("Title"), "Dinner");
    await fireEvent(screen.getByTestId("date-input"), "valueChange", {}, new Date(2025, 11, 24));
    await pressHeaderButton("Save");

    await waitFor(async () => {
      const expenses = await system.db
        .select()
        .from(tables.expenses)
        .where(eq(tables.expenses.groupId, "test-group-id"));

      expect(expenses).toHaveLength(1);
      expect(expenses[0].date).toBe("2025-12-24");
    });
  });

  it("should show validation errors if the form is invalid", async () => {
    const user = userEvent.setup();

    await renderRouter(routerContext, system, {
      initialUrl: newExpenseScreenUrl,
    });

    await user.clear(screen.getByLabelText("Title"));
    await pressHeaderButton("Save");

    await screen.findByText("Please enter a title");
  });

  it("should redirect to the group list if the group is not found", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/protected/groups/not-found/new-expense" });

    expect(await screen.findByText("Group list")).toBeOnTheScreen();
  });

  it("should handle receipt", async () => {
    const user = userEvent.setup();

    // actionIndex = 1 => "Choose a photo"
    showActionSheetWithOptions.mockImplementation((_, callback) => callback(1));

    await renderRouter(routerContext, system, {
      initialUrl: newExpenseScreenUrl,
    });

    await user.press(screen.getByRole("button", { name: /Scan a receipt/ }));

    await screen.findByDisplayValue("Test receipt");
  });

  it("should open the camera right away when opened from the scan action", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: `${newExpenseScreenUrl}?scan=1`,
    });

    await screen.findByDisplayValue("Test receipt");
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalled();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(showActionSheetWithOptions).not.toHaveBeenCalled();
  });

  describe("before the first scan", () => {
    const alert = jest.spyOn(Alert, "alert");

    const scanAndAnswer = async (buttonText: string) => {
      system.db.delete(authStorageTable).run();
      jest.mocked(ImagePicker.launchCameraAsync).mockClear();
      alert.mockImplementation((_title, _message, buttons?: AlertButton[]) => {
        buttons?.find((button) => button.text === buttonText)?.onPress?.();
      });
      await renderRouter(routerContext, system, { initialUrl: `${newExpenseScreenUrl}?scan=1` });
    };

    afterEach(() => {
      alert.mockReset();
    });

    it("asks to send the photo to Google, only once", async () => {
      await scanAndAnswer("Continue");

      await screen.findByDisplayValue("Test receipt");
      expect(await confirmReceiptSharing(system)).toBe(true);
      expect(alert.mock.calls.map(([title]) => title)).toEqual(["Send the photo to Google?"]);
    });

    it("doesn't take a photo when the user refuses", async () => {
      await scanAndAnswer("Cancel");

      screen.getByRole("button", { name: /Scan a receipt/ });
      expect(alert).toHaveBeenCalledTimes(1);
      expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
    });
  });

  it("should fall back to the photo library when the camera is unavailable", async () => {
    jest.mocked(ImagePicker.launchCameraAsync).mockRejectedValueOnce(new Error("Camera not available"));

    await renderRouter(routerContext, system, {
      initialUrl: `${newExpenseScreenUrl}?scan=1`,
    });

    await screen.findByDisplayValue("Test receipt");
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalled();
  });

  it("should clear the scan parameter once the scan has started", async () => {
    await renderRouter(routerContext, system, {
      initialUrl: `${newExpenseScreenUrl}?scan=1`,
    });

    await screen.findByDisplayValue("Test receipt");
    expect(screen).toHaveSearchParams({ groupId: "test-group-id" });
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalledTimes(1);
  });

  it("should show an error when neither the camera nor the photo library opens", async () => {
    jest.mocked(ImagePicker.launchCameraAsync).mockRejectedValueOnce(new Error("Camera not available"));
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockRejectedValueOnce(new Error("Library not available"));

    await renderRouter(routerContext, system, {
      initialUrl: `${newExpenseScreenUrl}?scan=1`,
    });

    await screen.findByText("An error occurred while scanning the receipt");
  });

  it("should open the photo library once access is granted", async () => {
    const user = userEvent.setup();
    showActionSheetWithOptions.mockImplementation((_, callback) => callback(1));
    jest.mocked(ImagePicker.getMediaLibraryPermissionsAsync).mockResolvedValueOnce({ granted: false } as never);

    await renderRouter(routerContext, system, {
      initialUrl: newExpenseScreenUrl,
    });

    await user.press(screen.getByRole("button", { name: /Scan a receipt/ }));

    await screen.findByDisplayValue("Test receipt");
    expect(ImagePicker.requestMediaLibraryPermissionsAsync).toHaveBeenCalled();
  });

  it.each([
    ["USD", [["Check the amounts", expect.stringContaining("in USD, but the group is in EUR")]]],
    ["EUR", []],
    [null, []],
  ] as const)("warns when the receipt isn't in the group's currency (%s)", async (detectedCurrency, alerts) => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const receipt = buildReceipt(buildGroup());
    jest.mocked(ServerConnector.prototype.parseReceipt).mockResolvedValueOnce({ receipt, detectedCurrency });

    try {
      await renderRouter(routerContext, system, { initialUrl: `${newExpenseScreenUrl}?scan=1` });
      await screen.findByDisplayValue(receipt.title);

      expect(alert.mock.calls).toEqual(alerts);
    } finally {
      alert.mockRestore();
    }
  });

  it("explains why the receipt can't be scanned beyond the daily limit", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    jest
      .mocked(ServerConnector.prototype.parseReceipt)
      .mockRejectedValueOnce(new DisplayableError("Scan limit reached", "Try again tomorrow"));

    try {
      await renderRouter(routerContext, system, { initialUrl: `${newExpenseScreenUrl}?scan=1` });
      await screen.findByTestId("amount-input");

      expect(alert.mock.calls).toEqual([["Scan limit reached", "Try again tomorrow"]]);
    } finally {
      alert.mockRestore();
    }
  });

  it("should take the total and the date of the receipt, then let the amount change", async () => {
    const user = userEvent.setup();
    showActionSheetWithOptions.mockImplementation((_, callback) => callback(1));
    jest.mocked(ServerConnector.prototype.parseReceipt).mockResolvedValueOnce({
      receipt: {
        items: [],
        total: Money.create({ amount: 2500, currency: "EUR" }),
        date: new Date(2026, 10, 7),
        title: "Restaurant",
      },
      detectedCurrency: "EUR",
    });

    await renderRouter(routerContext, system, {
      initialUrl: newExpenseScreenUrl,
    });

    await user.press(screen.getByRole("button", { name: /Scan a receipt/ }));
    await screen.findByDisplayValue("Restaurant");

    expect(screen.getByTestId("amount-input")).toHaveDisplayValue("25");
    expect(screen.getByTestId("date-input")).toHaveProp("value", new Date(2026, 10, 7).toDateString());

    await user.clear(screen.getByTestId("amount-input"));
    await user.type(screen.getByTestId("amount-input"), "30");
    await user.press(screen.getByRole("button", { name: /Alice/ }));
    await pressHeaderButton("Save");

    await waitFor(async () => {
      const expenses = await system.db
        .select()
        .from(tables.expenses)
        .where(eq(tables.expenses.groupId, "test-group-id"));

      expect(expenses).toHaveLength(1);
      expect(expenses[0].date).toBe("2026-11-07");
      expect(JSON.parse(expenses[0].splitExpense)).toMatchObject({ type: "equal", total: { amount: 3000 } });
    });
  });
});
