import NewGroupScreen from "@/app/protected/groups/new";
import { groupsTable, syncQueue } from "@/lib/db/schema";
import { GROUP_LIMIT } from "@/lib/groups";
import { system } from "@/test/system-setup";
import { createGroup } from "@/test/factories";
import { pressHeaderButton } from "@/test/header";
import { renderRouter } from "@/test/test-utils";
import { fireEvent, screen, userEvent } from "@testing-library/react-native";
import { Alert, Text } from "react-native";

const routerContext = {
  "/protected/index": () => <Text>Group list</Text>,
  "/protected/groups/new": () => <NewGroupScreen />,
};

const renderNewGroup = () => renderRouter(routerContext, system, { initialUrl: "/protected/groups/new" });

const fillAndSave = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByPlaceholderText("Name"), "Tokyo");
  await user.type(screen.getByPlaceholderText("New member"), "Alice");
  await pressHeaderButton("Save");
};

describe("NewGroupScreen", () => {
  it("creates the group in the device's currency by default", async () => {
    const user = userEvent.setup();
    await renderNewGroup();

    await fillAndSave(user);

    expect(
      system.db
        .select()
        .from(groupsTable)
        .all()
        .map((group) => group.currency),
    ).toEqual(["USD"]);
  });

  it("creates the group in the chosen currency", async () => {
    const user = userEvent.setup();
    await renderNewGroup();

    await fireEvent(screen.getByTestId("currency-picker"), "valueChange", "JPY");
    await fillAndSave(user);

    expect(
      system.db
        .select()
        .from(groupsTable)
        .all()
        .map((group) => group.currency),
    ).toEqual(["JPY"]);
  });

  it("focuses only the members added after the first one", async () => {
    const user = userEvent.setup();
    await renderNewGroup();

    await user.press(screen.getByText("Add a member"));

    expect(screen.getAllByPlaceholderText("New member").map((input) => input.props.autoFocus)).toEqual([false, true]);
  });

  it("explains why a group beyond the limit can't be created", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    for (let i = 0; i < GROUP_LIMIT; i++) {
      createGroup(system);
    }
    const user = userEvent.setup();
    await renderNewGroup();

    try {
      await fillAndSave(user);

      expect(alert).toHaveBeenCalledWith(
        "Too many groups",
        "You can be in at most 90 groups. Leave or delete one first.",
      );
    } finally {
      alert.mockRestore();
    }

    expect(system.db.select().from(groupsTable).all()).toHaveLength(GROUP_LIMIT);
    expect(system.db.select().from(syncQueue).all()).toEqual([]);
  });
});
