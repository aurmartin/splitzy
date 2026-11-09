import Check from "@expo/material-symbols/check.xml";
import Delete from "@expo/material-symbols/delete.xml";
import Edit from "@expo/material-symbols/edit.xml";
import MoreVert from "@expo/material-symbols/more_vert.xml";
import Settings from "@expo/material-symbols/settings.xml";
import Share from "@expo/material-symbols/share.xml";
import * as Sentry from "@sentry/react-native";
import { Color, Stack } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";

// SF Symbols on iOS, Material Symbols on Android: Stack.Toolbar only takes images there.
const icons = {
  save: { ios: "checkmark", android: Check },
  edit: { ios: "pencil", android: Edit },
  delete: { ios: "trash", android: Delete },
  share: { ios: "square.and.arrow.up", android: Share },
  settings: { ios: "gearshape", android: Settings },
  more: { ios: "ellipsis", android: MoreVert },
} as const;

type HeaderIcon = keyof typeof icons;

const getIcon = (icon: HeaderIcon) => (Platform.OS === "ios" ? icons[icon].ios : icons[icon].android);

const getDestructiveColor = () => (Platform.OS === "ios" ? Color.ios.systemRed : Color.android.material.error);

type HeaderMenuItem = {
  label: string;
  icon?: HeaderIcon;
  destructive?: boolean;
  onPress: () => void | Promise<void>;
};

type HeaderAction =
  | {
      label: string;
      icon: HeaderIcon;
      destructive?: boolean;
      onPress: () => void | Promise<void>;
    }
  | { menu: HeaderMenuItem[] };

const handlePress = (onPress: () => void | Promise<void>) => () => {
  Promise.resolve(onPress()).catch((error) => {
    Sentry.captureException(error);
    console.error("Header action error", error);
  });
};

// Stack.Toolbar only reads its direct Stack.Toolbar.* children, so actions are passed as data.
const HeaderActions = ({ actions }: { actions: HeaderAction[] }) => {
  const { t } = useTranslation();

  return (
    <Stack.Toolbar placement="right">
      {actions.map((action, index) =>
        "menu" in action ? (
          <Stack.Toolbar.Menu key={index} icon={getIcon("more")} accessibilityLabel={t("common.moreActions")}>
            {action.menu.map((item) => (
              <Stack.Toolbar.MenuAction
                key={item.label}
                icon={item.icon ? getIcon(item.icon) : undefined}
                destructive={item.destructive}
                onPress={handlePress(item.onPress)}
              >
                {item.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
        ) : (
          <Stack.Toolbar.Button
            key={index}
            icon={getIcon(action.icon)}
            accessibilityLabel={action.label}
            tintColor={action.destructive ? getDestructiveColor() : undefined}
            onPress={handlePress(action.onPress)}
          />
        ),
      )}
    </Stack.Toolbar>
  );
};

export { HeaderActions, type HeaderAction, type HeaderMenuItem };
