import { LoadingScreen } from "@/components/loading-screen";
import { allEdges } from "@/components/screen";
import { useSystem } from "@/components/system-provider";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import React from "react";
import { AppState } from "react-native";
import { useTranslation } from "react-i18next";
import * as Sentry from "@sentry/react-native";

function getQueryParams(input: string): {
  errorCode: string | null;
  params: Record<string, string>;
} {
  const url = new URL(input, "https://phony.example");

  const errorCode = url.searchParams.get("errorCode");
  url.searchParams.delete("errorCode");

  const params = Object.fromEntries(url.searchParams);
  if (url.hash) {
    new URLSearchParams(url.hash.replace(/^#/, "")).forEach((value, key) => {
      params[key] = value;
    });
  }

  return {
    errorCode,
    params,
  };
}

function reportLoginError(error: unknown, extra: Record<string, unknown>) {
  console.error(error);
  Sentry.captureException(error, { tags: { flow: "login-redirect" }, extra });
}

export default function RedirectScreen() {
  const url = Linking.useLinkingURL();
  const system = useSystem();
  const { t } = useTranslation();

  const createSessionFromUrl = React.useCallback(
    async (url: string) => {
      const { params, errorCode } = getQueryParams(url);

      if (errorCode) {
        reportLoginError(new Error(`Login redirect error: ${errorCode}`), { errorCode });
        return router.replace("/login");
      }

      const { access_token, refresh_token } = params;

      if (!access_token) {
        // Only the parameter names: the values are credentials.
        reportLoginError(new Error("No access_token provided"), { params: Object.keys(params) });
        return router.replace("/login");
      }

      const appStateAtRedirect = AppState.currentState;
      const { error } = await system.setSession({
        access_token,
        refresh_token,
      });

      if (error) {
        reportLoginError(error, {
          appStateAtRedirect,
          appState: AppState.currentState,
          errorName: error.name,
          status: error.status,
          code: error.code,
        });
        router.replace("/login");
      } else {
        router.replace("/protected");
      }
    },
    [system],
  );

  React.useEffect(() => {
    if (url) {
      setTimeout(() => {
        createSessionFromUrl(url).catch((error) => {
          reportLoginError(error, {});
          router.replace("/login");
        });
      }, 0);
    }
  }, [url, createSessionFromUrl]);

  return <LoadingScreen message={t("login.loading")} edges={allEdges} />;
}
