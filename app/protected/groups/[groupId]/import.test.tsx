import GroupImportScreen from "@/app/protected/groups/[groupId]/import";
import { getPendingInvitation } from "@/lib/groups";
import { system } from "@/test/system-setup";
import { renderRouter } from "@/test/test-utils";
import { act, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { Text } from "react-native";

const routerContext = {
  "/login": () => <Text>Login Page</Text>,
  "/protected/index": () => <Text>Group list</Text>,
  "/protected/groups/[groupId]/import": () => <GroupImportScreen />,
};

const renderImport = () => renderRouter(routerContext, system, { initialUrl: "/protected/groups/group-2/import" });

let getUser: jest.SpyInstance;

beforeEach(() => {
  getUser = jest
    .spyOn(system.supabaseConnector, "getUser")
    .mockResolvedValue({ data: { user: { id: "user-1" } }, error: null } as never);
});

afterEach(() => {
  getUser.mockRestore();
  jest.mocked(system.supabaseConnector.hasLocalSession).mockReturnValue(true);
});

describe("GroupImportScreen", () => {
  it("explains why the user can't join beyond the group limit", async () => {
    (system.supabaseConnector.insert as jest.Mock).mockResolvedValueOnce({
      error: { code: "23514", message: "group_limit_reached" },
    });

    await renderImport();

    await screen.findByText("Group list");
    screen.getByText("You can be in at most 90 groups. Leave or delete one first.");
  });

  it("tells the user to open the link again after another error", async () => {
    (system.supabaseConnector.insert as jest.Mock).mockResolvedValueOnce({
      error: { message: "Network request failed" },
    });

    await renderImport();

    await screen.findByText("Group list");
    screen.getByText("Couldn't load the group. Open the invitation link again to retry.");
  });

  it("goes back to the group list that was already open", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/protected" });

    await act(async () => router.navigate("/protected/groups/group-2/import"));

    await screen.findByText("Group list");
    expect(router.canGoBack()).toBe(false);
  });

  it("keeps the invitation for after the sign-in when there is no session", async () => {
    jest.mocked(system.supabaseConnector.hasLocalSession).mockReturnValue(false);

    await renderImport();

    await screen.findByText("Login Page");
    expect(getPendingInvitation(system)).toBe("group-2");
    expect(system.supabaseConnector.insert).not.toHaveBeenCalled();
  });
});
