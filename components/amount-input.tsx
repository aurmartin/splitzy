import { useFloatText } from "@/components/float-input";
import { Text } from "@/components/text";
import { getMinorUnitAmount } from "@/lib/currency";
import { getPrecision } from "@/lib/currency-codes";
import { Money } from "@/lib/money";
import { useColors } from "@/lib/theme";
import React from "react";
import { TextInput, View } from "react-native";
import type { TextInputInstance } from "react-native";

type AmountInputProps = {
  value: Money;
  onChange: (value: Money) => void;
  accessibilityLabel: string;
  ref?: React.Ref<TextInputInstance>;
};

const AmountInput = (props: AmountInputProps) => {
  const { value, onChange, accessibilityLabel, ref } = props;
  const colors = useColors();
  const { currency } = value;

  const { text, onChangeText, keyboardType } = useFloatText({
    value: Money.toUnit(value),
    onChange: (amount) => onChange(Money.create({ amount: getMinorUnitAmount(amount, currency), currency })),
    decimals: getPrecision(currency),
    emptyWhenZero: true,
  });

  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "center", gap: 8 }}>
      <TextInput
        ref={ref}
        testID="amount-input"
        accessibilityLabel={accessibilityLabel}
        value={text}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        placeholder="0"
        placeholderTextColor={colors.placeholder}
        selectionColor={colors.accent}
        style={{ fontSize: 56, fontWeight: "600", color: colors.label, textAlign: "right", padding: 0 }}
      />
      <Text type="headline" style={{ color: colors.secondaryLabel }}>
        {currency}
      </Text>
    </View>
  );
};

export { AmountInput };
