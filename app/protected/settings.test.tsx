import SettingsScreen from "@/app/protected/settings";
import { groupsTable, syncStateTable } from "@/lib/db/schema";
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
