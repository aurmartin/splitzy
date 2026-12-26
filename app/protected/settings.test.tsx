import SettingsScreen from "@/app/protected/settings";
import { acceptReceiptSharing, confirmReceiptSharing } from "@/components/confirm-receipt-sharing";
import { groupsTable, syncQueue, syncStateTable } from "@/lib/db/schema";
import { Env } from "@/lib/env";
import { system } from "@/test/system-setup";
import { createGroup } from "@/test/factories";
import { renderRouter } from "@/test/test-utils";
import { screen, userEvent } from "@testing-library/react-native";
import { router } from "expo-router";
import { Alert, Linking, Text } from "react-native";
import type { AlertButton } from "react-native";

const alert = jest.spyOn(Alert, "alert");

const answerAlert = (buttonText: string) =>
  alert.mockImplementation((_title, _message, buttons?: AlertButton[]) => {
    buttons?.find((button) => button.text === buttonText)?.onPress?.();
  });

const routerContext = {
  "/login": () => <Text>Login Page</Text>,
  "/protected/index": () => <Text>Group list</Text>,
  "/protected/settings": () => <SettingsScreen />,
};

const pressDeleteAccount = async () => {
  await renderRouter(routerContext, system, { initialUrl: "/protected/settings" });
  await userEvent.setup().press(screen.getByText("Delete my account"));
};

const localGroups = () => system.db.select().from(groupsTable).all();

describe("SettingsScreen", () => {
  beforeEach(() => {
    jest.mocked(system.supabaseConnector.signOut).mockClear();
    jest.mocked(system.supabaseConnector.deleteAccount).mockClear();
    createGroup(system);
  });

  afterEach(() => {
    alert.mockReset();
  });

  it("opens the privacy page", async () => {
    const openURL = jest.spyOn(Linking, "openURL").mockResolvedValue();
    await renderRouter(routerContext, system, { initialUrl: "/protected/settings" });

    await userEvent.setup().press(screen.getByText("Privacy"));

    expect(openURL).toHaveBeenCalledWith(`${Env.SERVER_URL}/privacy`);
    openURL.mockRestore();
  });

  it("asks the next user for receipt sharing consent after sign out", async () => {
    acceptReceiptSharing(system);
    await system.signOut();
    system.syncEngine.switchToUser("next-user");
    answerAlert("Cancel");

    expect(await confirmReceiptSharing(system)).toBe(false);
  });

  it("signs out and clears local data without deleting the account", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/protected/settings" });
    await userEvent.setup().press(screen.getByText("Sign out"));

    await screen.findByText("Login Page");
    expect(router.canGoBack()).toBe(false);
    expect(system.supabaseConnector.signOut).toHaveBeenCalledTimes(1);
    expect(system.supabaseConnector.deleteAccount).not.toHaveBeenCalled();
    expect(localGroups()).toEqual([]);
    expect(system.db.select().from(syncStateTable).get()).toMatchObject({ userId: null, cursor: null });
  });

  const signOutWithPendingChanges = async (choice: string) => {
    answerAlert(choice);
    system.db
      .insert(syncQueue)
      .values({
        operationType: "update",
        entityTable: "groups",
        entityId: localGroups()[0].id,
        changes: JSON.stringify({ name: "Trip" }),
        createdAt: new Date().toISOString(),
      })
      .run();
    await renderRouter(routerContext, system, { initialUrl: "/protected/settings" });
    await userEvent.setup().press(screen.getByText("Sign out"));
  };

  it("keeps unsynced changes when sign out is cancelled", async () => {
    await signOutWithPendingChanges("Cancel");

    expect(alert).toHaveBeenCalledWith(
      "Unsynced changes",
      expect.stringContaining("permanently lost"),
      expect.any(Array),
      expect.any(Object),
    );
    screen.getByText("Sign out");
    expect(system.supabaseConnector.signOut).not.toHaveBeenCalled();
    expect(system.syncEngine.hasLocalOperations()).toBe(true);
    expect(localGroups()).toHaveLength(1);
  });

  it("discards unsynced changes only after confirming sign out", async () => {
    await signOutWithPendingChanges("Sign out anyway");

    await screen.findByText("Login Page");
    expect(system.supabaseConnector.signOut).toHaveBeenCalledTimes(1);
    expect(system.supabaseConnector.deleteAccount).not.toHaveBeenCalled();
    expect(system.syncEngine.hasLocalOperations()).toBe(false);
    expect(localGroups()).toEqual([]);
  });

  it("keeps local data when sign out fails", async () => {
    jest.mocked(system.supabaseConnector.signOut).mockRejectedValueOnce(new Error("Network request failed"));
    await signOutWithPendingChanges("Sign out anyway");

    expect(system.syncEngine.hasLocalOperations()).toBe(true);
    await screen.findByText("Couldn't sign out. Check your connection.");
    screen.getByText("Sign out");
    expect(localGroups()).toHaveLength(1);
  });

  it("deletes the account and the local data once confirmed", async () => {
    answerAlert("Delete");

    await pressDeleteAccount();

    await screen.findByText("Login Page");
    expect(router.canGoBack()).toBe(false);
    expect(system.supabaseConnector.deleteAccount).toHaveBeenCalledTimes(1);
    expect(localGroups()).toEqual([]);
    expect(system.db.select().from(syncStateTable).get()).toMatchObject({ userId: null, cursor: null });
  });

  it("keeps the account when the confirmation is cancelled", async () => {
    answerAlert("Cancel");

    await pressDeleteAccount();

    screen.getByText("Delete my account");
    expect(system.supabaseConnector.deleteAccount).not.toHaveBeenCalled();
  });

  it("keeps the local data when Supabase can't delete the account", async () => {
    answerAlert("Delete");
    jest.mocked(system.supabaseConnector.deleteAccount).mockRejectedValueOnce(new Error("Network request failed"));

    await pressDeleteAccount();

    await screen.findByText("Couldn't delete the account. Check your connection.");
    screen.getByText("Delete my account");
    expect(localGroups()).toHaveLength(1);
  });
});
