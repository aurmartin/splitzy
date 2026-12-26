import { Card } from "@/components/card";
import { render, screen, userEvent } from "@testing-library/react-native";
import * as React from "react";
import { Text } from "react-native";

it("handles onPress events", async () => {
  const user = userEvent.setup();

  const onPressMock = jest.fn();
  await render(
    <Card onPress={onPressMock}>
      <Text>Clickable card</Text>
    </Card>,
  );

  await user.press(screen.getByText("Clickable card"));
  expect(onPressMock).toHaveBeenCalled();
});
