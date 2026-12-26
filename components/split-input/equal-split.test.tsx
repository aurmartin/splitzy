import * as React from "react";
import { render, screen } from "@testing-library/react-native";
import { EqualSplitInput, createEqualSplit } from "./equal-split";
import { Money } from "@/lib/money";

describe("EqualSplit", () => {
  describe("EqualSplitInput", () => {
    it("displays each member and their share", async () => {
      const mockSplit = {
        type: "equal" as const,
        total: Money.create({ amount: 2000, currency: "USD" }),
        members: ["user1", "user2"],
      };

      await render(<EqualSplitInput value={mockSplit} />);
      expect(screen.getByText("user1")).toBeOnTheScreen();
      expect(screen.getByText("user2")).toBeOnTheScreen();
      expect(screen.getAllByText("$10.00")).toHaveLength(2);
    });
  });

  describe("createEqualSplit", () => {
    it("creates equal split correctly", () => {
      const total = Money.create({ amount: 2000, currency: "USD" });
      const members = ["user1", "user2"];

      const result = createEqualSplit(total, members);

      expect(result.type).toBe("equal");
      expect(result.total).toBe(total);
      expect(result.members).toEqual(members);
    });
  });
});
