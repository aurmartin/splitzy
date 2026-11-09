import { Money } from "@/lib/money";
import React from "react";
import { FloatInput } from "./float-input";
import type { FloatInputProps } from "./float-input";
import { getMinorUnitAmount } from "@/lib/currency";
import { getPrecision } from "@/lib/currency-codes";

type MoneyInputProps = {
  value: Money;
  onChange: (value: Money) => void;
} & Omit<FloatInputProps, "value" | "onChange">;

const MoneyInput = (props: MoneyInputProps) => {
  const { value, onChange: onChangeProp, ...rest } = props;

  const onChange = React.useCallback(
    (numberValue: number) => {
      const currency = value.currency;

      onChangeProp(
        Money.create({
          amount: getMinorUnitAmount(numberValue, currency),
          currency,
        }),
      );
    },
    [onChangeProp, value],
  );

  return (
    <FloatInput value={Money.toUnit(value)} onChange={onChange} decimals={getPrecision(value.currency)} {...rest} />
  );
};

export { MoneyInput, type MoneyInputProps };
