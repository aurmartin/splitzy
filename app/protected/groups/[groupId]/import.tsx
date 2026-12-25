import { DisplayableError } from "@/lib/displayable-error";
import { clearPendingInvitation, savePendingInvitation, useImportGroup } from "@/lib/groups";
import { i18n } from "@/lib/i18n";
import * as Sentry from "@sentry/react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { LoadingScreen } from "@/components/loading-screen";
import { useSnackBar } from "@/components/snack-bar";
import { useSystem } from "@/components/system-provider";

export default function GroupImportScreen() {
  const { groupId }: { groupId: string } = useLocalSearchParams();
  const system = useSystem();
  const importGroup = useImportGroup();
  const { t } = useTranslation();
  const snackBar = useSnackBar();

  const hasSession = system.supabaseConnector.hasLocalSession();

  React.useEffect(() => {
    if (!hasSession) {
      savePendingInvitation(system, groupId);
      return;
    }

    importGroup(groupId)
      .catch((error) => {
        if (error instanceof DisplayableError) {
          snackBar.show(error.message, "error");
          return;
        }

        Sentry.captureException(error);
        console.error("Import group error", error);
        // `i18n.t` rather than `t`: a language change must not restart the import.
        snackBar.show(i18n.t("groups.importError"), "error");
      })
      .finally(() => {
        clearPendingInvitation(system);
        router.dismissTo("/protected");
      });
  }, [groupId, hasSession, importGroup, snackBar, system]);

  if (!hasSession) {
    return <Redirect href="/login" />;
  }

  return <LoadingScreen message={t("groups.importing")} />;
}
