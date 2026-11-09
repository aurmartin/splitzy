import { Env } from "@/lib/env";
import { useColors } from "@/lib/theme";
import { Stack } from "expo-router";
import React from "react";

const getAppTitle = () => {
  if (Env.APP_ENV === "development") {
    return "Splitzy Dev";
  }
  if (Env.APP_ENV === "preview") {
    return "Splitzy Preview";
  }
  return "Splitzy";
};

export default function ProtectedLayout() {
  const colors = useColors();

  return (
    <Stack
      screenOptions={{
        title: "",
        headerBackButtonDisplayMode: "minimal",
        headerTintColor: colors.label,
        headerStyle: { backgroundColor: colors.background },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ title: getAppTitle() }} />
      <Stack.Screen name="groups/[groupId]/import" options={{ headerShown: false, gestureEnabled: false }} />
    </Stack>
  );
}
