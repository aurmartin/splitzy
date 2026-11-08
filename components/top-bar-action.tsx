import { useActionSheet } from "@expo/react-native-action-sheet";
import { Ionicons } from "@expo/vector-icons";
import { Pressable } from "react-native";
import React from "react";
import { useTranslation } from "react-i18next";

interface TopBarActionProps {
  onPress?: () => void;
  iconName: keyof typeof Ionicons.glyphMap;
  label?: string;
  type?: "normal" | "destructive";
}

const TopBarAction = (props: TopBarActionProps) => {
  const { onPress, iconName, label, type = "normal" } = props;

  const backgroundColor = React.useMemo(() => {
    if (type === "destructive") {
      return "hsl(348, 45%, 85%)";
    }
    return "white";
  }, [type]);

  const rippleColor = React.useMemo(() => {
    if (type === "destructive") {
      return "hsl(348, 40%, 80%)";
    }
    return "hsl(0 0% 90%)";
  }, [type]);

  const iconColor = React.useMemo(() => {
    if (type === "destructive") {
      return "hsl(348, 40%, 50%)";
    }
    return "black";
  }, [type]);

  const style = React.useMemo(() => {
    return {
      backgroundColor,
      padding: 8,
      borderRadius: 24,
    };
  }, [backgroundColor]);

  return (
    <Pressable onPress={onPress} style={style} android_ripple={{ color: rippleColor }}>
      <Ionicons accessibilityLabel={label} name={iconName} size={24} color={iconColor} />
    </Pressable>
  );
};

type TopBarSpecificActionProps = Omit<TopBarActionProps, "iconName"> & {
  iconName?: keyof typeof Ionicons.glyphMap;
};

const TopBarDeleteAction = (props: TopBarSpecificActionProps) => {
  const { t } = useTranslation();
  return <TopBarAction iconName="trash" type="destructive" label={t("common.delete")} {...props} />;
};

const TopBarSaveAction = (props: TopBarSpecificActionProps) => {
  const { t } = useTranslation();
  return <TopBarAction iconName="checkmark" label={t("common.save")} {...props} />;
};

type TopBarMenuItem = {
  label: string;
  destructive?: boolean;
  onPress: () => void;
};

const TopBarMenuAction = ({ items }: { items: TopBarMenuItem[] }) => {
  const { showActionSheetWithOptions } = useActionSheet();
  const { t } = useTranslation();

  const showMenu = () => {
    showActionSheetWithOptions(
      {
        options: [...items.map((item) => item.label), t("common.cancel")],
        cancelButtonIndex: items.length,
        destructiveButtonIndex: items.flatMap((item, index) => (item.destructive ? [index] : [])),
      },
      (index) => {
        if (index !== undefined && index < items.length) {
          items[index].onPress();
        }
      },
    );
  };

  return <TopBarAction iconName="ellipsis-horizontal" label={t("common.moreActions")} onPress={showMenu} />;
};

export { TopBarAction, TopBarDeleteAction, TopBarMenuAction, TopBarSaveAction, type TopBarMenuItem };
