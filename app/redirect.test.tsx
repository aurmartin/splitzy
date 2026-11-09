import RedirectScreen from "@/app/redirect";
import { SupabaseConnector } from "@/lib/supabase-connector";
import { system } from "@/test/system-setup";
import * as Sentry from "@sentry/react-native";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { renderRouter } from "@/test/test-utils";
import { screen } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import { Text } from "react-native";

const routerContext = {
  "/redirect": () => <RedirectScreen />,
  "/login": () => <Text>Login Page</Text>,
  "/protected/index": () => <Text>Protected</Text>,
};

jest.mock("@sentry/react-native", () => ({
  ...jest.requireActual("@sentry/react-native"),
  captureException: jest.fn(),
}));

jest.mock("expo-linking", () => ({
  ...jest.requireActual("expo-linking"),
  useLinkingURL: jest.fn().mockReturnValue("/redirect"),
}));

describe("RedirectScreen", () => {
  it("should render snapshot", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/redirect" });
    expect(screen.toJSON()).toMatchSnapshot();
  });

  it("should redirect to protected route when correct link is provided", async () => {
    const url = `/redirect?access_token=token&refresh_token=test-refresh-token`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Protected");
  });

  it("should retry when the network connection is lost", async () => {
    const setSession = jest.mocked(SupabaseConnector.prototype.setSession);
    setSession.mockClear();
    setSession.mockResolvedValueOnce({
      data: { user: null, session: null },
      error: new AuthRetryableFetchError("fetch failed: The network connection was lost.", 0),
    });

    const url = `/redirect?access_token=token&refresh_token=test-refresh-token`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Protected", {}, { timeout: 2000 });
    expect(setSession).toHaveBeenCalledTimes(2);
  });

  it("should report the error to Sentry when the session can't be set", async () => {
    const error = new AuthApiError("Invalid JWT", 403, "bad_jwt");
    jest.mocked(SupabaseConnector.prototype.setSession).mockResolvedValueOnce({
      data: { user: null, session: null },
      error,
    });

    const url = `/redirect?access_token=token&refresh_token=test-refresh-token`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Login Page");
    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { flow: "login-redirect" },
      extra: expect.objectContaining({ status: 403, code: "bad_jwt" }),
    });
  });

  it("should redirect to login page when no access_token is provided", async () => {
    const url = `/redirect?refresh_token=test-refresh-token`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Login Page");
  });

  it("should redirect to login page when errorCode is provided", async () => {
    const url = `/redirect?errorCode=test-error-code`;
    jest.mocked(Linking.useLinkingURL).mockReturnValue(url);
    await renderRouter(routerContext, system, { initialUrl: url });
    await screen.findByText("Login Page");
  });
});
