import { alertInForeground } from "@/components/alert-in-foreground";
import { LoadingScreen } from "@/components/loading-screen";
import { allEdges } from "@/components/screen";
import { useSystem } from "@/components/system-provider";
import { Env } from "@/lib/env";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import React from "react";
import { AppState } from "react-native";
import { useTranslation } from "react-i18next";
import * as Sentry from "@sentry/react-native";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";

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
      const refuseLink = (error: unknown, extra: Record<string, unknown>) => {
        reportLoginError(error, extra);
        alertInForeground(
          t("login.failedTitle"),
          t(isAuthRetryableFetchError(error) ? "login.networkError" : "login.invalidLink"),
        );
        router.replace("/login");
      };

      const { params, errorCode } = getQueryParams(url);

      if (errorCode) {
        return refuseLink(new Error(`Login redirect error: ${errorCode}`), { errorCode });
      }

      const { code, access_token, refresh_token } = params;
      // Anyone can forge a link with their own session, so only accept the ones of `npm run db:login`.
      const isDevLogin = Env.APP_ENV === "development" && access_token;

      if (!code && !isDevLogin) {
        // Only the parameter names: the values are credentials.
        return refuseLink(new Error("No code provided"), { params: Object.keys(params) });
      }

      const appStateAtRedirect = AppState.currentState;
      const { error } = code
        ? await system.signInWithCode(code)
        : await system.setSession({ access_token, refresh_token });

      if (error) {
        refuseLink(error, {
          appStateAtRedirect,
          appState: AppState.currentState,
          errorName: error.name,
          status: error.status,
          code: error.code,
        });
      } else {
        // Not "/protected": the index resumes the invitation opened before signing in, if any.
        router.replace("/");
      }
    },
    [system, t],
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
