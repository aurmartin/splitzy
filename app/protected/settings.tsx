import { Button } from "@/components/button";
import { confirm } from "@/components/confirm";
import { Screen } from "@/components/screen";
import { useSnackBar } from "@/components/snack-bar";
import { useSystem } from "@/components/system-provider";
import { Env } from "@/lib/env";
import { Stack, useRouter } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";

export default function SettingsScreen() {
  const router = useRouter();
  const system = useSystem();
  const snackBar = useSnackBar();
  const { t } = useTranslation();

  const handleDeleteAccount = async () => {
    const confirmed = await confirm({
      title: t("settings.deleteAccountTitle"),
      message: t("settings.deleteAccountMessage"),
      confirmText: t("common.delete"),
      destructive: true,
    });

    if (!confirmed) {
      return;
    }

    try {
      await system.deleteAccount();

      router.replace("/login");
    } catch (error) {
      console.error("Delete account error", error);
      snackBar.show(t("settings.deleteAccountError"), "error");
    }
  };

  return (
    <Screen>
      <Stack.Title>{t("settings.title")}</Stack.Title>

      <View style={{ gap: 8 }}>
        <Button type="secondary" onPress={() => Linking.openURL(`${Env.SERVER_URL}/privacy`)}>
          {t("settings.privacy")}
        </Button>
        <Button type="destructive" onPress={handleDeleteAccount}>
          {t("settings.deleteAccount")}
        </Button>
      </View>
    </Screen>
  );
}
