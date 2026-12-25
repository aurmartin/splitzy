import { getDecimalSeparator } from "@/lib/locale";
import React from "react";
import { TextInput } from "./text-input";
import type { TextInputProps } from "./text-input";

type FloatInputProps = {
  value: number;
  onChange: (value: number) => void;
  // Digits allowed after the decimal point; any number when omitted.
  decimals?: number;
} & Omit<TextInputProps, "onChange" | "value">;

// Both separators are accepted whatever the locale: the iOS keypad only offers
// the region's one, and some Android keyboards only offer ".".
const getPattern = (decimals: number | undefined): RegExp => {
  if (decimals === undefined) return /^[0-9]*([.,][0-9]*)?$/;
  if (decimals === 0) return /^[0-9]*$/;
  return new RegExp(`^[0-9]*([.,][0-9]{0,${decimals}})?$`);
};

const getPlaceholder = (decimals: number | undefined): string => {
  if (decimals === 0) return "0";
  return `0${getDecimalSeparator()}${"0".repeat(decimals ?? 2)}`;
};

const parse = (text: string): number => parseFloat(text.replace(",", ".")) || 0;

const format = (value: number): string => value.toString().replace(".", getDecimalSeparator());

const useFloatText = (params: {
  value: number;
  onChange: (value: number) => void;
  decimals?: number;
  emptyWhenZero?: boolean;
}) => {
  const { value, onChange, decimals, emptyWhenZero } = params;
  const display = (value: number) => (emptyWhenZero && value === 0 ? "" : format(value));
  const [text, setText] = React.useState(() => display(value));
  const [prevValue, setPrevValue] = React.useState(value);

  // Sync the text with the value when it changes from the outside.
  if (value !== prevValue) {
    setPrevValue(value);
    if (value !== parse(text)) {
      setText(display(value));
    }
  }

  const onChangeText = (textValue: string) => {
    if (!getPattern(decimals).test(textValue)) {
      return;
    }

    const parsedValue = parse(textValue);

    onChange(parsedValue);
    setText((prevText) => {
      // Typing a digit after the initial "0" replaces it, but "0," starts a decimal.
      if (prevText === "0" && /^[0-9]+$/.test(textValue)) {
        return format(parsedValue);
      }
      return textValue;
    });
  };

  return {
    text,
    onChangeText,
    keyboardType: decimals === 0 ? ("number-pad" as const) : ("decimal-pad" as const),
    placeholder: getPlaceholder(decimals),
  };
};

const FloatInput = (props: FloatInputProps) => {
  const { value, onChange, decimals, ...rest } = props;
  const { text, onChangeText, keyboardType, placeholder } = useFloatText({ value, onChange, decimals });

  return (
    <TextInput
      testID="float-input"
      value={text}
      onChangeText={onChangeText}
      keyboardType={keyboardType}
      placeholder={placeholder}
      selectTextOnFocus
      {...rest}
    />
  );
};

export { FloatInput, useFloatText, type FloatInputProps };
