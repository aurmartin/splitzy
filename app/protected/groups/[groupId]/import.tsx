import { DisplayableError } from "@/lib/displayable-error";
import { useImportGroup } from "@/lib/groups";
import { i18n } from "@/lib/i18n";
import * as Sentry from "@sentry/react-native";
import { router, useLocalSearchParams } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { LoadingScreen } from "@/components/loading-screen";
import { useSnackBar } from "@/components/snack-bar";

export default function GroupImportScreen() {
  const { groupId }: { groupId: string } = useLocalSearchParams();
  const importGroup = useImportGroup();
  const { t } = useTranslation();
  const snackBar = useSnackBar();

  React.useEffect(() => {
    importGroup(groupId)
      .catch((error) => {
        if (error instanceof DisplayableError) {
          snackBar.show(error.message, "error");
          return;
        }

        Sentry.captureException(error);
        console.error("Import group error", error);
        // `i18n.t` rather than `t`: a language change must not restart the import.
        snackBar.show(i18n.t("common.error"), "error");
      })
      .finally(() => router.replace("/protected"));
  }, [groupId, importGroup, snackBar]);

  return <LoadingScreen message={t("groups.importing")} />;
}
