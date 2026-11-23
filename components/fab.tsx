import type { PropsWithChildren } from "react";
import React from "react";
import { StyleSheet, View } from "react-native";
import { Pressable } from "@/components/pressable";
import { useColors } from "@/lib/theme";

type Props = PropsWithChildren<{
  onPress: () => void;
  accessibilityLabel: string;
}>;

function FAB(props: Props) {
  const { children, onPress, accessibilityLabel } = props;
  const colors = useColors();

  return (
    <View style={styles.wrapper}>
      <Pressable
        testID="fab-button"
        style={[styles.fab, { backgroundColor: colors.accent }]}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        android_ripple={{ color: colors.accentContainer }}
      >
        {children}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    bottom: 30,
    right: 16,
    zIndex: 100,
  },
  fab: {
    padding: 16,
    borderRadius: 16,
    elevation: 2,
    shadowColor: "black",
  },
});

export { FAB };
