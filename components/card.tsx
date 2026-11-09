import { Pressable } from "@/components/pressable";
import { View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

type CardProps = {
  children: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

function Card(props: CardProps) {
  if (props.onPress) {
    return (
      <Pressable
        style={[
          {
            borderRadius: 8,
            backgroundColor: "white",
            overflow: "hidden",
            padding: 14,
          },
          props.style,
        ]}
        android_ripple={{ color: "hsl(0, 0, 40%)" }}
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
            backgroundColor: "white",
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
