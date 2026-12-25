import Index from "@/app/index";
import RedirectScreen from "@/app/redirect";
import { Env } from "@/lib/env";
import { savePendingInvitation } from "@/lib/groups";
import { SupabaseConnector } from "@/lib/supabase-connector";
import { system } from "@/test/system-setup";
import * as Sentry from "@sentry/react-native";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { renderRouter } from "@/test/test-utils";
import { screen } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import { Alert, Text } from "react-native";

const routerContext = {
  "/index": () => <Index />,
  "/redirect": () => <RedirectScreen />,
  "/login": () => <Text>Login Page</Text>,
  "/protected/index": () => <Text>Protected</Text>,
  "/protected/groups/[groupId]/import": () => <Text>Group import</Text>,
};

jest.mock("@sentry/react-native", () => ({
  ...jest.requireActual("@sentry/react-native"),
  captureException: jest.fn(),
}));

jest.mock("expo-linking", () => ({
  ...jest.requireActual("expo-linking"),
  useLinkingURL: jest.fn().mockReturnValue("/redirect"),
}));

const invalidLink = ["Couldn't sign in", "This link isn't valid on this phone. Request a new one."];

describe("RedirectScreen", () => {
  let alert: jest.SpyInstance;

  beforeEach(() => {
    alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  afterEach(() => alert.mockRestore());

  it("should render snapshot", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/redirect" });
    expect(screen.toJSON()).toMatchSnapshot();
  });

  it("should redirect to protected route when correct link is provided", async () => {
    const url = `/redirect?code=test-code`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Protected");
  });

  it("should resume the invitation opened before signing in", async () => {
    savePendingInvitation(system, "group-1");

    const url = `/redirect?code=test-code`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Group import");
  });

  it("should retry when the network connection is lost", async () => {
    const exchangeCode = jest.mocked(SupabaseConnector.prototype.exchangeCode);
    exchangeCode.mockClear();
    exchangeCode.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthRetryableFetchError("fetch failed: The network connection was lost.", 0),
    });

    const url = `/redirect?code=test-code`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Protected", {}, { timeout: 2000 });
    expect(exchangeCode).toHaveBeenCalledTimes(2);
    expect(alert).not.toHaveBeenCalled();
  });

  it("should tell the user to open the link again when the network stays down", async () => {
    const signInWithCode = jest.spyOn(system, "signInWithCode").mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthRetryableFetchError("fetch failed: The network connection was lost.", 0),
    });

    const url = `/redirect?code=test-code`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Login Page");
    signInWithCode.mockRestore();
    expect(alert.mock.calls).toEqual([
      ["Couldn't sign in", "Check your internet connection, then open the link again."],
    ]);
  });

  it("should report the error to Sentry when the code is refused", async () => {
    const error = new AuthApiError("invalid flow state", 404, "flow_state_not_found");
    jest.mocked(SupabaseConnector.prototype.exchangeCode).mockResolvedValueOnce({
      data: { user: null, session: null },
      error,
    });

    const url = `/redirect?code=test-code`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Login Page");
    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { flow: "login-redirect" },
      extra: expect.objectContaining({ status: 404, code: "flow_state_not_found" }),
    });
    expect(alert.mock.calls).toEqual([invalidLink]);
  });

  it("should redirect to login page when no code is provided", async () => {
    const url = `/redirect?error=access_denied&error_code=otp_expired`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Login Page");
    expect(alert.mock.calls).toEqual([invalidLink]);
  });

  it.each([
    ["development", "Protected"],
    ["preview", "Login Page"],
    ["production", "Login Page"],
  ] as const)("should only accept a link carrying a session in development (%s)", async (appEnv, page) => {
    const env = jest.replaceProperty(Env, "APP_ENV", appEnv);
    const url = `/redirect?access_token=token&refresh_token=test-refresh-token`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);

    try {
      await renderRouter(routerContext, system, { initialUrl: url });
      await screen.findByText(page);
    } finally {
      env.restore();
    }
  });

  it("should redirect to login page when errorCode is provided", async () => {
    const url = `/redirect?errorCode=test-error-code`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Login Page");
  });
});
