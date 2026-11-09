import * as React from "react";
import { render, screen } from "@testing-library/react-native";

import { Text } from "./text";

it("renders correctly", async () => {
  await render(<Text>Snapshot test!</Text>);
  expect(screen.toJSON()).toMatchSnapshot();
});

it("renders correctly with type", async () => {
  await render(<Text type="title">Snapshot test!</Text>);
  expect(screen.toJSON()).toMatchSnapshot();
});

it("renders correctly with style", async () => {
  await render(<Text style={{ fontSize: 20 }}>Snapshot test!</Text>);
  expect(screen.toJSON()).toMatchSnapshot();
});

it("inherits the color of a parent Text", async () => {
  await render(
    <Text style={{ color: "red" }}>
      Parent <Text testID="child">child</Text>
    </Text>,
  );
  expect(screen.getByTestId("child")).not.toHaveStyle({ color: expect.anything() });
});
