import { PercentageSplitInput, createPercentageSplit } from "@/components/split-input/percentage-split";
import type { PercentageSplit } from "@/lib/expenses";
import { render, userEvent, screen } from "@testing-library/react-native";
import { Money } from "@/lib/money";
import * as React from "react";

describe("PercentageSplit", () => {
  describe("PercentageSplitInput", () => {
    it("renders correctly", async () => {
      const mockSplit = {
        type: "percentage" as const,
        total: Money.create({ amount: 1000, currency: "USD" }),
        ratios: { user1: 100 },
        members: ["user1"],
      } as PercentageSplit;

      await render(<PercentageSplitInput value={mockSplit} onChange={() => {}} />);
      expect(screen.toJSON()).toMatchSnapshot();
    });

    it("handles percentage changes", async () => {
      const user = userEvent.setup();

      const mockSplit = {
        type: "percentage" as const,
        total: Money.create({ amount: 1000, currency: "USD" }),
        ratios: { user1: 60, user2: 40 },
        members: ["user1", "user2"],
      } as PercentageSplit;

      const mockOnChange = jest.fn();
      await render(<PercentageSplitInput value={mockSplit} onChange={mockOnChange} />);

      const input = screen.getByDisplayValue("60");
      await user.clear(input);
      await user.type(input, "65");

      expect(mockOnChange).toHaveBeenCalledWith(
        expect.objectContaining({
          ratios: expect.objectContaining({ user1: 65 }),
        }),
      );
    });
  });

  describe("createPercentageSplit", () => {
    it("creates equal percentage splits correctly", () => {
      const total = Money.create({ amount: 2000, currency: "USD" });
      const members = ["user1", "user2"];

      const result = createPercentageSplit(total, members);

      expect(result.type).toBe("percentage");
      expect(Object.keys(result.ratios)).toHaveLength(2);
      expect(result.ratios["user1"]).toBe(50);
      expect(result.ratios["user2"]).toBe(50);
      expect(result.total).toBe(total);
      expect(result.members).toEqual(members);
    });

    it("handles odd number of members correctly", () => {
      const total = Money.create({ amount: 3000, currency: "USD" });
      const members = ["user1", "user2", "user3"];

      const result = createPercentageSplit(total, members);

      expect(Object.keys(result.ratios)).toHaveLength(3);
      // First two members should have equal ratios
      expect(result.ratios["user1"]).toBe(33);
      expect(result.ratios["user2"]).toBe(33);
      // Last member should get the remainder to ensure 100% total
      expect(result.ratios["user3"]).toBe(34);
      // Verify total is 100%
      expect(Object.values(result.ratios).reduce((sum, ratio) => sum + ratio, 0)).toBe(100);
    });

    it("spreads the remainder between the members of a large group", () => {
      const total = Money.create({ amount: 1000, currency: "USD" });
      const members = Array.from({ length: 18 }, (_, index) => `user${index}`);

      const ratios = Object.values(createPercentageSplit(total, members).ratios);

      expect([...new Set(ratios)]).toEqual([5, 6]);
      expect(ratios.reduce((sum, ratio) => sum + ratio, 0)).toBe(100);
    });

    it("handles single member", () => {
      const total = Money.create({ amount: 1000, currency: "USD" });
      const members = ["user1"];

      const result = createPercentageSplit(total, members);

      expect(Object.keys(result.ratios)).toHaveLength(1);
      expect(result.ratios["user1"]).toBe(100);
    });

    it("handles no members", () => {
      const total = Money.create({ amount: 1000, currency: "USD" });
      const members = [] as string[];

      const result = createPercentageSplit(total, members);

      expect(Object.keys(result.ratios)).toHaveLength(0);
    });
  });
});
