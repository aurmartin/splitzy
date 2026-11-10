import { render, screen } from "@testing-library/react-native";
import { Money } from "@/lib/money";
import * as React from "react";

import { AmountInput } from "./amount-input";

const eur = (amount: number) => Money.create({ amount, currency: "EUR" });

describe("AmountInput", () => {
  it("shows zero as an empty field, including when the value comes back to zero", async () => {
    const onChange = jest.fn();
    const { rerender } = await render(<AmountInput accessibilityLabel="Amount" value={eur(0)} onChange={onChange} />);
    expect(screen.getByLabelText("Amount")).toHaveDisplayValue("");

    await rerender(<AmountInput accessibilityLabel="Amount" value={eur(1250)} onChange={onChange} />);
    expect(screen.getByLabelText("Amount")).toHaveDisplayValue("12.5");

    await rerender(<AmountInput accessibilityLabel="Amount" value={eur(0)} onChange={onChange} />);
    expect(screen.getByLabelText("Amount")).toHaveDisplayValue("");
  });
});
