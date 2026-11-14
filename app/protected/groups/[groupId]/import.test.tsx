import GroupImportScreen from "@/app/protected/groups/[groupId]/import";
import { system } from "@/test/system-setup";
import { renderRouter } from "@/test/test-utils";
import { screen } from "@testing-library/react-native";
import { Text } from "react-native";

const routerContext = {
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

afterEach(() => getUser.mockRestore());

describe("GroupImportScreen", () => {
  it("explains why the user can't join beyond the group limit", async () => {
    (system.supabaseConnector.insert as jest.Mock).mockResolvedValueOnce({
      error: { code: "23514", message: "group_limit_reached" },
    });

    await renderImport();

    await screen.findByText("Group list");
    screen.getByText("You can be in at most 90 groups. Leave or delete one first.");
  });

  it("shows a generic message for other errors", async () => {
    (system.supabaseConnector.insert as jest.Mock).mockResolvedValueOnce({
      error: { message: "Network request failed" },
    });

    await renderImport();

    await screen.findByText("Group list");
    screen.getByText("An error occurred");
  });
});
