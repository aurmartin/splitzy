import { router, useFocusEffect } from "expo-router";
import type { Href } from "expo-router";
import React from "react";

// Goes back to a screen already in the stack, which `Redirect` would open a second time.
const DismissTo = ({ href }: { href: Href }) => {
  useFocusEffect(React.useCallback(() => router.dismissTo(href), [href]));

  return null;
};

export { DismissTo };
