import { useColors } from "@/lib/theme";
import type { StyleProp, ViewStyle } from "react-native";
import { Pressable, View } from "react-native";
import { Text } from "./text";

type ChipProps = {
  label: string;
  isSelected: boolean;
  onPress: () => void;
};

function Chip(props: ChipProps) {
  const { label, isSelected, onPress } = props;
  const colors = useColors();

  const style = {
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: isSelected ? colors.accent : colors.fill,
    borderRadius: 16,
  };

  return (
    <Pressable
      onPress={onPress}
      style={style}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected: isSelected }}
    >
      <Text type="bodyMedium" style={{ color: isSelected ? colors.onAccent : colors.label }}>
        {label}
      </Text>
    </Pressable>
  );
}

type ChipListItem = {
  label: string;
  value: string;
};

type ChipListProps = {
  onChange: (value: string) => void;
  value: string | string[];
  items: ChipListItem[];
  style?: StyleProp<ViewStyle>;
};

function ChipList(props: ChipListProps) {
  const { onChange, value, items, style } = props;

  const isSelected = (item: ChipListItem) => {
    if (Array.isArray(value)) {
      return value.includes(item.value);
    }
    return item.value === value;
  };

  return (
    <View style={[{ flexDirection: "row", flexWrap: "wrap", gap: 8 }, style]}>
      {items.map((item) => (
        <Chip key={item.value} label={item.label} isSelected={isSelected(item)} onPress={() => onChange(item.value)} />
      ))}
    </View>
  );
}

export { ChipList, type ChipListProps };
