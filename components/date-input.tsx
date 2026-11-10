import { Pressable } from "@/components/pressable";
import { Text } from "@/components/text";
import { CalendarDate } from "@/lib/calendar-date";
import { formatDate } from "@/lib/locale";
import { useColorStrings, useColors } from "@/lib/theme";
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import React from "react";
import { Platform, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

type DateInputProps = {
  label: string;
  value: CalendarDate;
  onChange: (value: CalendarDate) => void;
  style?: StyleProp<ViewStyle>;
};

const AndroidDatePicker = (props: DateInputProps) => {
  const { value, onChange } = props;
  const { accent } = useColorStrings();
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button">
        <Text>{formatDate(CalendarDate.toDate(value), { day: "numeric", month: "short", year: "numeric" })}</Text>
      </Pressable>
      {open ? (
        <DateTimePicker
          value={CalendarDate.toDate(value)}
          accentColor={accent}
          onValueChange={(_, date) => {
            setOpen(false);
            onChange(CalendarDate.fromDate(date));
          }}
          onDismiss={() => setOpen(false)}
        />
      ) : null}
    </>
  );
};

const DateInput = (props: DateInputProps) => {
  const { label, value, onChange, style } = props;
  const colors = useColors();
  const { accent } = useColorStrings();

  return (
    <View
      style={[
        {
          borderRadius: 8,
          paddingHorizontal: 16,
          backgroundColor: colors.surface,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          height: 55,
        },
        style,
      ]}
    >
      <Text>{label}</Text>
      {Platform.OS === "android" ? (
        <AndroidDatePicker {...props} />
      ) : (
        <DateTimePicker
          testID="date-input"
          display="compact"
          accentColor={accent}
          value={CalendarDate.toDate(value)}
          onValueChange={(_, date) => onChange(CalendarDate.fromDate(date))}
        />
      )}
    </View>
  );
};

export { DateInput, type DateInputProps };
