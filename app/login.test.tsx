import Index from "@/app/index";
import LoginScreen from "@/app/login";
import { savePendingInvitation } from "@/lib/groups";
import { system } from "@/test/system-setup";
import { renderRouter } from "@/test/test-utils";
import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import type { AuthError } from "@supabase/supabase-js";
import { screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";

const routerContext = {
  "/index": () => <Index />,
  "/login": () => <LoginScreen />,
  "/protected/index": () => <Text>Protected</Text>,
};

describe("LoginScreen", () => {
  beforeEach(() => {
    jest.mocked(system.supabaseConnector.getSession).mockResolvedValue({ data: { session: null }, error: null });
  });

  it("should render snapshot", async () => {
    await renderRouter(routerContext, system, { initialUrl: "/login" });
    expect(screen.toJSON()).toMatchSnapshot();
  });

  it("should mention the invitation the user opened", async () => {
    savePendingInvitation(system, "group-1");
    await renderRouter(routerContext, system, { initialUrl: "/login" });
    screen.getByText("You've been invited to a group: you'll join it once you've signed in.");
  });

  it("should allow user to sign in with email", async () => {
    const user = userEvent.setup();
    await renderRouter(routerContext, system, { initialUrl: "/login" });

    await user.type(screen.getByPlaceholderText("Email"), "test@test.com");
    await user.press(screen.getByRole("button"));

    await screen.findByText("We emailed you a sign-in link. Open it on this phone.");
  });

  it("should ignore the spaces around the email", async () => {
    const user = userEvent.setup();
    await renderRouter(routerContext, system, { initialUrl: "/login" });

    await user.type(screen.getByPlaceholderText("Email"), "test@test.com ");
    await user.press(screen.getByRole("button"));

    expect(system.supabaseConnector.signInWithOtp).toHaveBeenCalledWith("test@test.com");
  });

  it("should sign in from the keyboard", async () => {
    const user = userEvent.setup();
    await renderRouter(routerContext, system, { initialUrl: "/login" });

    await user.type(screen.getByPlaceholderText("Email"), "test@test.com", { submitEditing: true });

    expect(system.supabaseConnector.signInWithOtp).toHaveBeenCalledWith("test@test.com");
  });

  it.each([
    [new AuthApiError("invalid format", 400, "validation_failed"), "This email address isn't valid."],
    [
      new AuthApiError("only after 42 seconds", 429, "over_email_send_rate_limit"),
      "Too many requests. Wait a moment, then try again.",
    ],
    [new AuthRetryableFetchError("Network request failed", 0), "Check your internet connection, then try again."],
    [new AuthRetryableFetchError("Error sending confirmation email", 500), "An error occurred"],
    [new Error("Unexpected"), "An error occurred"],
  ])("should explain the error (%s)", async (error, message) => {
    jest
      .mocked(system.supabaseConnector.signInWithOtp)
      .mockResolvedValueOnce({ data: { user: null, session: null }, error: error as AuthError });
    const user = userEvent.setup();
    await renderRouter(routerContext, system, { initialUrl: "/login" });

    await user.type(screen.getByPlaceholderText("Email"), "test@test.com");
    await user.press(screen.getByRole("button"));

    await screen.findByText(message);
  });

  it("should redirect to protected route if user is signed in", async () => {
    (system.supabaseConnector.getSession as jest.Mock).mockResolvedValueOnce({
      data: {
        session: {
          user: { email: "test@test.com" },
        },
      },
    });

    await renderRouter(routerContext, system, { initialUrl: "/login" });

    await screen.findByText("Protected");
  });
});
