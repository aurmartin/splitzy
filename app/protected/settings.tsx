import { Button } from "@/components/button";
import { confirm } from "@/components/confirm";
import { LoadingScreen } from "@/components/loading-screen";
import { Screen } from "@/components/screen";
import { useSnackBar } from "@/components/snack-bar";
import { useSystem } from "@/components/system-provider";
import { Env } from "@/lib/env";
import { Stack, useRouter } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { Linking, Modal, View } from "react-native";

export default function SettingsScreen() {
  const router = useRouter();
  const system = useSystem();
  const snackBar = useSnackBar();
  const { t } = useTranslation();

  const [signingOut, setSigningOut] = React.useState(false);

  const handleSignOut = async () => {
    if (system.syncEngine.hasLocalOperations()) {
      const confirmed = await confirm({
        title: t("settings.signOutTitle"),
        message: t("settings.signOutPending"),
        confirmText: t("settings.signOutAnyway"),
        destructive: true,
      });

      if (!confirmed) {
        return;
      }
    }

    setSigningOut(true);
    try {
      await system.signOut();
      router.replace("/login");
    } catch (error) {
      console.error("Sign out error", error);
      snackBar.show(t("settings.signOutError"), "error");
    } finally {
      setSigningOut(false);
    }
  };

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
        <Button type="primary" onPress={handleSignOut}>
          {t("settings.signOut")}
        </Button>
        <Button type="destructive" onPress={handleDeleteAccount}>
          {t("settings.deleteAccount")}
        </Button>
      </View>
      <Modal visible={signingOut}>
        <LoadingScreen message={t("settings.signingOut")} />
      </Modal>
    </Screen>
  );
}
