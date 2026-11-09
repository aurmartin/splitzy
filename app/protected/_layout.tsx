import { Colors } from "@/lib/constants";
import { Env } from "@/lib/env";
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
  return (
    <Stack
      screenOptions={{
        title: "",
        headerBackButtonDisplayMode: "minimal",
        headerTintColor: "black",
        headerStyle: { backgroundColor: Colors.background },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: Colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: getAppTitle() }} />
      <Stack.Screen name="groups/[groupId]/import" options={{ headerShown: false, gestureEnabled: false }} />
    </Stack>
  );
}
