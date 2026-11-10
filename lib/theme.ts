import { DynamicColorIOS, Platform, PlatformColor, useColorScheme } from "react-native";
import type { NativeColorValue } from "react-native";

type ColorName =
  | "background"
  | "surface"
  | "label"
  | "secondaryLabel"
  | "placeholder"
  | "fill"
  | "accent"
  | "onAccent"
  | "accentContainer"
  | "onAccentContainer"
  | "destructive"
  | "positive"
  | "negative"
  | "positiveContainer"
  | "negativeContainer";

type Colors = Record<ColorName, string | NativeColorValue>;

const accent = {
  light: { accent: "#0E727A", accentContainer: "#DDEBEC", onAccentContainer: "#0C6168" },
  dark: { accent: "#1B9AA3", accentContainer: "#1C3C3F", onAccentContainer: "#6BBDC3" },
};

const light: Record<ColorName, string> = {
  background: "#F2F2F7",
  surface: "#FFFFFF",
  label: "#000000",
  secondaryLabel: "rgba(60, 60, 67, 0.6)",
  placeholder: "rgba(60, 60, 67, 0.3)",
  fill: "rgba(120, 120, 128, 0.16)",
  ...accent.light,
  onAccent: "#FFFFFF",
  destructive: "#B3261E",
  positive: "#1E7B34",
  negative: "#B3261E",
  positiveContainer: "#DDF3E2",
  negativeContainer: "#FBE2E0",
};

const dark: Record<ColorName, string> = {
  background: "#000000",
  surface: "#1C1C1E",
  label: "#FFFFFF",
  secondaryLabel: "rgba(235, 235, 245, 0.6)",
  placeholder: "rgba(235, 235, 245, 0.3)",
  fill: "rgba(120, 120, 128, 0.32)",
  ...accent.dark,
  onAccent: "#FFFFFF",
  destructive: "#F2B8B5",
  positive: "#30D158",
  negative: "#FF6961",
  positiveContainer: "#123D1E",
  negativeContainer: "#401614",
};

const dynamic = (name: ColorName) => DynamicColorIOS({ light: light[name], dark: dark[name] }) as NativeColorValue;

const ios: Colors | null =
  Platform.OS === "ios"
    ? {
        background: PlatformColor("systemGroupedBackground"),
        surface: PlatformColor("secondarySystemGroupedBackground"),
        label: PlatformColor("label"),
        secondaryLabel: PlatformColor("secondaryLabel"),
        placeholder: PlatformColor("placeholderText"),
        fill: PlatformColor("secondarySystemFill"),
        accent: dynamic("accent"),
        onAccent: light.onAccent,
        accentContainer: dynamic("accentContainer"),
        onAccentContainer: dynamic("onAccentContainer"),
        destructive: DynamicColorIOS({ light: "#D70015", dark: "#FF453A" }) as NativeColorValue,
        positive: dynamic("positive"),
        negative: dynamic("negative"),
        positiveContainer: dynamic("positiveContainer"),
        negativeContainer: dynamic("negativeContainer"),
      }
    : null;

const useColors = (): Colors => {
  const scheme = useColorScheme();

  if (ios) return ios;

  return scheme === "dark" ? dark : light;
};

const useColorStrings = (): Record<ColorName, string> => (useColorScheme() === "dark" ? dark : light);

export { useColors, useColorStrings, type Colors };
