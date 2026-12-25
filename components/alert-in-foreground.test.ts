import { alertInForeground } from "@/components/alert-in-foreground";
import { Alert, AppState } from "react-native";
import type { AppStateStatus } from "react-native";

it("waits for the app to be in the foreground", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  const { currentState } = AppState;
  AppState.currentState = "background";
  const remove = jest.fn();
  let changeState!: (state: AppStateStatus) => void;
  const addEventListener = jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    changeState = listener;
    return { remove };
  });

  try {
    alertInForeground("Title", "Message");
    changeState("inactive");
    expect(alert).not.toHaveBeenCalled();

    changeState("active");
    expect(alert.mock.calls).toEqual([["Title", "Message"]]);
    expect(remove).toHaveBeenCalled();
  } finally {
    alert.mockRestore();
    AppState.currentState = currentState;
    addEventListener.mockRestore();
  }
});
