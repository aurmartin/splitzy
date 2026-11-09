import { getPrecision } from "@/lib/currency-codes";
import { Money } from "@/lib/money";
import type { Currency } from "@/lib/money";
import { getDeviceLocale } from "@/lib/locale";
import type { Colors } from "@/lib/theme";

const DEFAULT_CURRENCY: Currency = "EUR";

const getAmountColor = (amount: Money, colors: Colors): Colors[keyof Colors] => {
  if (amount.amount > 0) return colors.positive;
  if (amount.amount < 0) return colors.negative;
  return colors.label;
};

const getAbsoluteAmount = (amount: Money): Money => {
  return amount.amount < 0 ? Money.negate(amount) : amount;
};

const getMinorUnitAmount = (amount: number, currency: Currency): number => {
  // Floats like 1.1 * 100 are not exact (110.00000000000001)
  return Math.round(amount * 10 ** getPrecision(currency));
};

const getDeviceCurrency = (): Currency => {
  const code = getDeviceLocale().currencyCode;
  return code && Money.isCurrency(code) ? code : DEFAULT_CURRENCY;
};

export { getAmountColor, getAbsoluteAmount, getMinorUnitAmount, getDeviceCurrency };
