import { Alert, AppState } from "react-native";

// An alert opened while the app is in the background never shows: wait for the user to come back.
const alertInForeground = (title: string, message: string) => {
  if (AppState.currentState !== "background") {
    Alert.alert(title, message);
    return;
  }

  const subscription = AppState.addEventListener("change", (state) => {
    if (state === "active") {
      subscription.remove();
      Alert.alert(title, message);
    }
  });
};

export { alertInForeground };
