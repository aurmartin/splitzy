import { Pressable } from "@/components/pressable";
import { useColors } from "@/lib/theme";
import { View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

type CardProps = {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

function Card(props: CardProps) {
  const colors = useColors();

  if (props.onPress) {
    return (
      <Pressable
        style={[
          {
            borderRadius: 8,
            backgroundColor: colors.surface,
            overflow: "hidden",
            padding: 14,
          },
          props.style,
        ]}
        accessibilityRole="button"
        android_ripple={{ color: colors.fill }}
        onPress={props.onPress}
      >
        {props.children}
      </Pressable>
    );
  } else {
    return (
      <View
        style={[
          {
            backgroundColor: colors.surface,
            borderRadius: 8,
            padding: 14,
          },
          props.style,
        ]}
      >
        {props.children}
      </View>
    );
  }
}

export { Card };
