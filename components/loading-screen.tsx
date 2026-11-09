import React from "react";
import { ActivityIndicator, View } from "react-native";
import { Screen } from "@/components/screen";
import type { Edge } from "react-native-safe-area-context";
import { useColors } from "@/lib/theme";
import { Text } from "@/components/text";

function LoadingScreen(props: { message: string; edges?: Edge[] }) {
  const colors = useColors();

  return (
    <Screen edges={props.edges}>
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          gap: 16,
        }}
      >
        <ActivityIndicator size="large" color={colors.accent} />
        <Text>{props.message}</Text>
      </View>
    </Screen>
  );
}

export { LoadingScreen };
