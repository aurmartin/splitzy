import { TextInput as RNTextInput, View } from "react-native";
import type { TextInputInstance, TextInputProps as RNTextInputProps, StyleProp, ViewStyle } from "react-native";
import { Text } from "./text";
import { useColors } from "@/lib/theme";
import React from "react";

type TextInputProps = {
  label?: string;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  ref?: React.Ref<TextInputInstance>;
} & RNTextInputProps;

function TextInput(props: TextInputProps) {
  const { ref, label, right, style, ...rest } = props;
  const colors = useColors();

  return (
    <View
      style={[
        {
          borderRadius: 8,
          paddingHorizontal: 16,
          backgroundColor: colors.surface,
          flexDirection: "row",
          alignItems: "center",
          height: 55,
        },
        style,
      ]}
    >
      {label ? <Text>{label}</Text> : null}

      <View style={{ flex: 1, justifyContent: "center" }}>
        <RNTextInput
          {...rest}
          ref={ref}
          style={{
            flex: 1,
            textAlign: label ? "right" : "left",
            fontSize: 16,
            color: colors.label,
            paddingTop: 0,
            paddingBottom: 0,
          }}
          placeholderTextColor={colors.placeholder}
          selectionColor={colors.accent}
          accessibilityLabel={label ?? rest.accessibilityLabel}
        />
      </View>

      {right ? <View style={{ marginLeft: 2 }}>{right}</View> : null}
    </View>
  );
}

export { TextInput, type TextInputProps };
