import { Pressable } from "@/components/pressable";
import type { PressableProps } from "@/components/pressable";
import { Text } from "@/components/text";
import { useColors } from "@/lib/theme";
import { Ionicons } from "@expo/vector-icons";
import type { StyleProp, ViewStyle } from "react-native";
import { StyleSheet } from "react-native";

type ButtonProps = PressableProps & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  type?: "primary" | "secondary" | "destructive";
  icon?: keyof typeof Ionicons.glyphMap;
};

function Button(props: ButtonProps) {
  const { type = "primary", children, style, icon, ...rest } = props;
  const colors = useColors();
  const color = type === "destructive" ? colors.destructive : colors.accent;
  const backgroundColor = type === "secondary" ? "transparent" : colors.surface;

  return (
    <Pressable {...rest} style={[styles.button, { backgroundColor }, style]} accessibilityRole="button">
      {icon ? <Ionicons name={icon} size={20} color={color} aria-hidden /> : null}
      <Text style={{ color }}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    gap: 8,
    borderRadius: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
});

export { Button };
