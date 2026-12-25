import Index from "@/app/index";
import { getPendingInvitation, savePendingInvitation } from "@/lib/groups";
import GroupImportScreen from "@/app/protected/groups/[groupId]/import";
import { system } from "@/test/system-setup";
import { renderRouter } from "@/test/test-utils";
import { screen } from "@testing-library/react-native";
import { Text } from "react-native";

const routerContext = {
  "/index": () => <Index />,
  "/login": () => <Text>Login Page</Text>,
  "/protected/index": () => <Text>Group list</Text>,
  "/protected/groups/[groupId]/import": () => <GroupImportScreen />,
};

const renderIndex = () => renderRouter(routerContext, system, { initialUrl: "/" });

describe("Index", () => {
  let getUser: jest.SpyInstance;

  beforeEach(() => {
    getUser = jest
      .spyOn(system.supabaseConnector, "getUser")
      .mockResolvedValue({ data: { user: { id: "user-1" } }, error: null } as never);
  });

  afterEach(() => getUser.mockRestore());

  it("opens the login page without a session", async () => {
    jest.mocked(system.supabaseConnector.hasLocalSession).mockReturnValueOnce(false);

    await renderIndex();

    await screen.findByText("Login Page");
  });

  it("opens the group list with a session", async () => {
    await renderIndex();

    await screen.findByText("Group list");
    expect(system.supabaseConnector.insert).not.toHaveBeenCalled();
  });

  it("joins the last group the user was invited to before signing in", async () => {
    savePendingInvitation(system, "group-1");
    savePendingInvitation(system, "group-2");

    await renderIndex();

    await screen.findByText("Group list");
    expect(system.supabaseConnector.insert).toHaveBeenCalledTimes(1);
    expect(system.supabaseConnector.insert).toHaveBeenCalledWith("members", { user_id: "user-1", group_id: "group-2" });
    expect(getPendingInvitation(system)).toBeUndefined();
  });
});
