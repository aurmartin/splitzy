import { Pressable } from "@/components/pressable";
import type { PressableProps } from "@/components/pressable";
import { Text } from "@/components/text";
import { Colors } from "@/lib/constants";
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
  const color = type === "destructive" ? Colors.red : Colors.primary;

  return (
    <Pressable {...rest} style={[styles.button, styles[type], style]} accessibilityRole="button">
      {icon ? <Ionicons name={icon} size={20} color={color} /> : null}
      <Text style={{ color }}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  primary: {
    backgroundColor: "white",
  },
  secondary: {
    backgroundColor: "transparent",
  },
  destructive: {
    backgroundColor: "white",
  },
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
