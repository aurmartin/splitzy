import { Text } from "@/components/text";
import { CURRENCIES } from "@/lib/currency-codes";
import type { Currency } from "@/lib/currency-codes";
import { Host, Picker } from "@expo/ui";
import React from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useColors } from "@/lib/theme";

type CurrencyPickerProps = {
  value: Currency;
  onChange: (currency: Currency) => void;
};

function CurrencyPicker(props: CurrencyPickerProps) {
  const { value, onChange } = props;
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <View
      style={{
        borderRadius: 8,
        paddingHorizontal: 16,
        backgroundColor: colors.surface,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        height: 55,
      }}
    >
      <Text>{t("common.currency")}</Text>
      <Host matchContents>
        <Picker<Currency> testID="currency-picker" selectedValue={value} onValueChange={onChange}>
          {CURRENCIES.map((currency) => (
            <Picker.Item key={currency} label={currency} value={currency} />
          ))}
        </Picker>
      </Host>
    </View>
  );
}

export { CurrencyPicker, type CurrencyPickerProps };
