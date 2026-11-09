import type { StyleProp, TextStyle } from "react-native";
import { StyleSheet } from "react-native";
import { Text } from "@/components/text";

type LabelProps = {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
};

function Label(props: LabelProps) {
  return (
    <Text type="titleMedium" style={[styles.label, props.style]}>
      {props.children}
    </Text>
  );
}

const styles = StyleSheet.create({
  label: {
    marginBottom: 2,
    textTransform: "uppercase",
  },
});

export { Label };
