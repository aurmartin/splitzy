// @ts-ignore
import mockRNCNetInfo from "@react-native-community/netinfo/jest/netinfo-mock";
import { randomUUID as mockRandomUUID } from "crypto";
import { ClientEnv as mockClientEnv } from "@/env";
import { i18n } from "@/lib/i18n";

jest.mock("expo-crypto", () => ({
  randomUUID: mockRandomUUID,
}));

jest.mock("expo-font", () => {
  return {
    isLoaded: jest.fn().mockReturnValue(true),
  };
});

jest.mock("@react-native-community/netinfo", () => mockRNCNetInfo);

// react-native-mmkv uses its own in-memory mock under Jest, but still imports
// react-native-nitro-modules, which requires a native TurboModule on load.
jest.mock("react-native-nitro-modules", () => ({
  NitroModules: {},
}));

jest.mock("@expo/react-native-action-sheet");

jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: jest.fn().mockResolvedValue({
    canceled: false,
    assets: [{ base64: "test-base64" }],
  }),
  getMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({
    granted: true,
  }),
  launchCameraAsync: jest.fn().mockResolvedValue({
    canceled: false,
    assets: [{ base64: "test-base64" }],
  }),
  getCameraPermissionsAsync: jest.fn().mockResolvedValue({
    granted: true,
  }),
  requestMediaLibraryPermissionsAsync: jest.fn().mockResolvedValue({
    granted: true,
  }),
}));

jest.mock("@expo/ui/community/datetime-picker", () => {
  const { createElement } = jest.requireActual<typeof import("react")>("react");
  const DateTimePicker = (props: {
    testID?: string;
    value: Date;
    onValueChange?: (event: object, date: Date) => void;
  }) =>
    createElement("DateTimePicker", {
      testID: props.testID,
      value: props.value.toDateString(),
      onValueChange: props.onValueChange,
    });
  return { __esModule: true, default: DateTimePicker, DateTimePicker };
});

jest.mock("@/lib/env", () => {
  return { Env: mockClientEnv };
});

jest.mock("@/lib/supabase-connector");
jest.mock("@/lib/server-connector");

// Components only get translations once the i18next instance is initialized,
// which the root layout does in the app.
void i18n.changeLanguage("en");
