import { Text } from "@/components/text";
import { encodeGroup } from "@/lib/groups";
import { system } from "@/test/system-setup";
import { createGroup } from "@/test/factories";
import { getHeaderTitle, pressHeaderButton } from "@/test/header";
import { getToolbarItemLabels, pressToolbarButton } from "@/test/toolbar";
import { Platform } from "react-native";
import { renderRouter } from "@/test/test-utils";
import { fireEvent, screen, userEvent } from "@testing-library/react-native";
import GroupsScreen from ".";

const routerContext = {
  "/protected/index": () => <GroupsScreen />,
  "/protected/groups/:id": () => <Text>Group Details</Text>,
  "/protected/groups/new": () => <Text>New Group</Text>,
  "/protected/settings": () => <Text>Settings screen</Text>,
};

describe("GroupsScreen", () => {
  it("should render snapshot", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/protected" });
    expect(screen.toJSON()).toMatchSnapshot();
  });

  it("should render correct title", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/protected" });

    expect(getHeaderTitle()).toBe("Splitzy Dev");
  });

  it("should open the settings", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/protected" });

    await pressHeaderButton("Settings");

    screen.getByText("Settings screen");
  });

  it("should render groups", async () => {
    createGroup(system, { name: "Group 1", members: ["Alice", "Bob"] });

    await renderRouter(routerContext, system, { initialUrl: "/protected" });

    screen.getByText("Group 1");
    screen.getByText("Alice, Bob");
  });

  it("should render no members message", async () => {
    createGroup(system, { members: [] });

    await renderRouter(routerContext, system, { initialUrl: "/protected" });

    screen.getByText("(no members)");
  });

  it("should render empty state", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/protected" });
    screen.getByText("No groups yet. Create one to get started.");
  });

  it("should allow the user to refresh the groups", async () => {
    const group = createGroup(system, { name: "initial group name" });

    await renderRouter(routerContext, system, { initialUrl: "/protected" });

    screen.getByText("initial group name");

    const updatedGroup = { ...encodeGroup(group), name: "updated group name" };
    jest.mocked(system.supabaseConnector.pullChanges).mockResolvedValueOnce({
      data: { cursor: "1", systemIdentifier: "1", groups: [updatedGroup], expenses: [] },
      error: null,
    });
    jest
      .mocked(system.supabaseConnector.selectVisibleGroupIds)
      .mockResolvedValueOnce({ data: [group.id], error: null });

    await fireEvent(screen.getByTestId("groups-flat-list"), "onRefresh");

    await screen.findByText("updated group name");
  });

  it("should navigate to the new group screen", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/protected" });
    expect(screen.queryByTestId("fab-button")).toBeNull();
    await pressToolbarButton("New group");

    screen.getByText("New Group");
  });

  it("should keep the floating button on Android", async () => {
    const platform = jest.replaceProperty(Platform, "OS", "android");
    try {
      await renderRouter(routerContext, system, { initialUrl: "/protected" });
      expect(getToolbarItemLabels()).toEqual([]);
      await fireEvent.press(screen.getByTestId("fab-button"));

      screen.getByText("New Group");
    } finally {
      platform.restore();
    }
  });

  it("should navigate to the group details screen", async () => {
    const user = userEvent.setup();
    const group = createGroup(system);

    await renderRouter(routerContext, system, { initialUrl: "/protected" });
    await user.press(screen.getByText(group.name));

    screen.getByText("Group Details");
  });
});
