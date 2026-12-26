import { DevUi } from "@/components/dev-ui";
import { allEdges, Screen } from "@/components/screen";
import { SnackBarProvider } from "@/components/snack-bar";
import { SystemProvider } from "@/components/system-provider";
import { Text } from "@/components/text";
import { tables } from "@/lib/db/schema";
import { Env } from "@/lib/env";
import { i18n } from "@/lib/i18n";
import { configureReachability } from "@/lib/network";
import { System } from "@/lib/system";
import { useColors } from "@/lib/theme";
import type { FallbackRender } from "@sentry/react";
import * as Sentry from "@sentry/react-native";
import { drizzle } from "drizzle-orm/expo-sqlite";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import { openDatabaseSync } from "expo-sqlite";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { Platform, View, useColorScheme } from "react-native";
import { ActionSheetProvider } from "@expo/react-native-action-sheet";

if (Env.APP_ENV !== "development") {
  Sentry.init({
    dsn: "https://3aee514840b1dc9932c41c86ef30e6cb@o4507203999694848.ingest.de.sentry.io/4508896492060752",
    environment: Env.APP_ENV,
    enableAutoSessionTracking: false,

    // uncomment the line below to enable Spotlight (https://spotlightjs.com)
    // spotlight: __DEV__,
  });
}

const sqliteDatabase = openDatabaseSync("sqlite.db", {
  enableChangeListener: true,
});

sqliteDatabase.runSync("PRAGMA journal_mode = WAL");

const db = drizzle(sqliteDatabase, { schema: { ...tables } });

configureReachability();

const system = new System(db);

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const colors = useColors();

  const navigationTheme = React.useMemo(() => {
    const base = colorScheme === "dark" ? DarkTheme : DefaultTheme;

    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.background,
        card: colors.background,
        text: colors.label,
        notification: colors.destructive,
      },
    };
  }, [colorScheme, colors]);

  React.useEffect(() => {
    system.init().catch((error) => Sentry.captureException(error));

    return () => {
      system.dispose().catch((error) => Sentry.captureException(error));
    };
  }, []);

  return (
    <Sentry.ErrorBoundary fallback={ErrorBoundary}>
      <ActionSheetProvider>
        <SnackBarProvider>
          <SystemProvider system={system}>
            <ThemeProvider value={navigationTheme}>
              <StatusBar style="auto" />

              <Stack screenOptions={{ headerShown: false, animation: "none" }} />

              {Platform.OS === "web" ? <DevUi /> : null}
            </ThemeProvider>
          </SystemProvider>
        </SnackBarProvider>
      </ActionSheetProvider>
    </Sentry.ErrorBoundary>
  );
}

const ErrorBoundary: FallbackRender = ({ resetError }) => {
  const colors = useColors();

  return (
    <Screen edges={allEdges}>
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          gap: 16,
        }}
      >
        <Text type="title">{i18n.t("errorBoundary.title")}</Text>
        <Text type="titleMedium" style={{ color: colors.accent }} onPress={resetError}>
          {i18n.t("errorBoundary.back")}
        </Text>
      </View>
    </Screen>
  );
};
