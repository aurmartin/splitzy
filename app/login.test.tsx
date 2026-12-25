import Index from "@/app/index";
import LoginScreen from "@/app/login";
import { savePendingInvitation } from "@/lib/groups";
import { system } from "@/test/system-setup";
import { renderRouter } from "@/test/test-utils";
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

  it("should handle sign in error", async () => {
    const user = userEvent.setup();
    await renderRouter(routerContext, system, { initialUrl: "/login" });

    (system.supabaseConnector.signInWithOtp as jest.Mock).mockImplementation(() => {
      throw new Error("Invalid email");
    });

    await user.type(screen.getByPlaceholderText("Email"), "test@test.com");
    await user.press(screen.getByRole("button"));

    await screen.findByText("Invalid email");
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
