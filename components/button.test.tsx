import { Button } from "@/components/button";
import { render, screen, userEvent } from "@testing-library/react-native";
import * as React from "react";

it("handles onPress events", async () => {
  const user = userEvent.setup();

  const onPressMock = jest.fn();
  await render(<Button onPress={onPressMock}>Press me!</Button>);

  await user.press(screen.getByText("Press me!"));
  expect(onPressMock).toHaveBeenCalled();
});

it("ignores presses when disabled", async () => {
  const user = userEvent.setup();
  const onPressMock = jest.fn();
  await render(
    <Button disabled onPress={onPressMock}>
      Press me!
    </Button>,
  );

  const button = screen.getByRole("button", { name: "Press me!" });
  expect(button).toBeDisabled();
  await user.press(button);
  expect(onPressMock).not.toHaveBeenCalled();
});
