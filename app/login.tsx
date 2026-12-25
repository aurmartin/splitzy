import { Button } from "@/components/button";
import { LoadingScreen } from "@/components/loading-screen";
import { allEdges, Screen } from "@/components/screen";
import { Text } from "@/components/text";
import { TextInput } from "@/components/text-input";
import { useSystem } from "@/components/system-provider";
import { getPendingInvitation } from "@/lib/groups";
import { useColors } from "@/lib/theme";
import { useRouter } from "expo-router";
import React from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet } from "react-native";
import { isAuthApiError, isAuthRetryableFetchError } from "@supabase/supabase-js";

type PromiseState = {
  loading: boolean;
  error?: string;
  success?: string;
};

type Action = { type: "start" } | { type: "error"; payload: string } | { type: "success"; payload: string };

function promiseStateReducer(_state: PromiseState, action: Action) {
  switch (action.type) {
    case "start":
      return { loading: true };
    case "error":
      return { loading: false, error: action.payload };
    case "success":
      return { loading: false, success: action.payload };
  }
}

const getErrorKey = (error: unknown) => {
  if (isAuthRetryableFetchError(error) && error.status === 0) {
    return "login.offline";
  }

  if (isAuthApiError(error) && error.status === 429) {
    return "login.tooManyRequests";
  }

  if (isAuthApiError(error) && (error.code === "validation_failed" || error.code === "email_address_invalid")) {
    return "login.invalidEmail";
  }

  return "common.error";
};

export default function LoginScreen() {
  const router = useRouter();
  const system = useSystem();
  const { t } = useTranslation();
  const colors = useColors();

  const [email, setEmail] = React.useState("");
  const [hasPendingInvitation] = React.useState(() => getPendingInvitation(system) !== undefined);
  const [state, dispatch] = React.useReducer(promiseStateReducer, {
    loading: false,
  });

  React.useEffect(() => {
    system.supabaseConnector
      .getSession()
      .then(({ data }) => {
        if (data.session) {
          router.replace("/");
        }
      })
      .catch((error) => console.error("Error in getSession", error));
  }, [router, system.supabaseConnector]);

  const signInWithEmail = React.useCallback(async () => {
    try {
      dispatch({ type: "start" });

      const { error } = await system.supabaseConnector.signInWithOtp(email.trim());

      if (error) {
        throw error;
      }

      dispatch({
        type: "success",
        payload: t("login.checkEmail"),
      });
    } catch (error) {
      console.error("Error in signInWithEmail", error);

      dispatch({
        type: "error",
        payload: t(getErrorKey(error)),
      });
    }
  }, [dispatch, system.supabaseConnector, email, t]);

  if (state.loading) {
    return <LoadingScreen message={t("login.loading")} edges={allEdges} />;
  }

  return (
    <Screen edges={allEdges}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <Text type="displayLarge" style={{ textAlign: "center", marginBottom: 32, marginTop: 32 }}>
          {t("login.welcome")}
        </Text>

        <Text type="headlineMedium">{t("login.title")}</Text>

        {hasPendingInvitation && <Text>{t("login.invited")}</Text>}

        {state.error && <Text style={{ color: colors.negative }}>{state.error}</Text>}

        {state.success && <Text style={{ color: colors.positive }}>{state.success}</Text>}

        <Text>{t("login.description")}</Text>

        <TextInput
          autoComplete="email"
          keyboardType="email-address"
          autoCorrect={false}
          autoCapitalize="none"
          placeholder={t("login.email")}
          value={email}
          onChangeText={setEmail}
          returnKeyType="send"
          onSubmitEditing={signInWithEmail}
        />

        <Button onPress={signInWithEmail} accessibilityLabel={t("login.submitLabel")}>
          {t("login.submit")}
        </Button>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 8,
    gap: 20,
  },
});
