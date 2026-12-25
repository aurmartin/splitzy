import { FloatInput } from "@/components/float-input";
import { Text } from "@/components/text";
import type { PercentageSplit } from "@/lib/expenses";
import type { Money } from "@/lib/money";
import React from "react";
import { ListGroup } from "@/components/list-group";

const PercentageSplitInput = (props: { value: PercentageSplit; onChange: (value: PercentageSplit) => void }) => {
  const { value, onChange } = props;

  const handleInputChange = (member: string, ratio: number) => {
    onChange({
      ...value,
      ratios: {
        ...value.ratios,
        [member]: ratio,
      },
    });
  };

  return (
    <ListGroup>
      {Object.entries(value.ratios).map(([member, ratio]) => (
        <FloatInput
          key={member}
          label={member}
          right={<Text>%</Text>}
          style={{ minWidth: 50, padding: 0 }}
          value={ratio}
          onChange={(value) => handleInputChange(member, value)}
        />
      ))}
    </ListGroup>
  );
};

const createPercentageSplit = (total: Money, members: string[]): PercentageSplit => {
  const ratio = Math.floor(100 / members.length);
  const remainder = 100 % members.length;
  const ratios = Object.fromEntries(
    members.map((member, index) => [member, index < members.length - remainder ? ratio : ratio + 1]),
  );

  return {
    type: "percentage",
    total,
    ratios,
    members,
  };
};

export { createPercentageSplit, PercentageSplitInput };
