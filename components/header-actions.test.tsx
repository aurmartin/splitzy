import { HeaderActions } from "@/components/header-actions";
import { system } from "@/test/system-setup";
import { getHeaderItemLabels } from "@/test/header";
import { act, fireEvent, renderRouter, screen } from "@/test/test-utils";
import React from "react";
import { Pressable, Text } from "react-native";

// Mimics a screen that replaces its form, and so its actions, with a loader.
const ToggleScreen = () => {
  const [loading, setLoading] = React.useState(false);

  return loading ? (
    <Text>Loading</Text>
  ) : (
    <>
      <HeaderActions
        actions={[
          { menu: [{ label: "Delete", icon: "delete", destructive: true, onPress: () => {} }] },
          { label: "Save", icon: "save", onPress: () => {} },
        ]}
      />
      <Pressable onPress={() => setLoading(true)}>
        <Text>Start loading</Text>
      </Pressable>
    </>
  );
};

describe("HeaderActions", () => {
  it("removes the buttons when unmounted", async () => {
    await renderRouter({ "/protected/index": () => <ToggleScreen /> }, system, { initialUrl: "/protected" });
    // UIKit lists right bar items from the right edge.
    expect(getHeaderItemLabels()).toEqual(["Save", "More actions"]);

    await act(async () => {
      await fireEvent.press(screen.getByText("Start loading"));
    });

    expect(getHeaderItemLabels()).toEqual([]);
  });
});
