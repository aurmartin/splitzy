import * as React from "react";
import { render, screen } from "@testing-library/react-native";

import { Text } from "./text";

it("inherits the color of a parent Text", async () => {
  await render(
    <Text style={{ color: "red" }}>
      Parent <Text testID="child">child</Text>
    </Text>,
  );
  expect(screen.getByTestId("child")).not.toHaveStyle({ color: expect.anything() });
});
