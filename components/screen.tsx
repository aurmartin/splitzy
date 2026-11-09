import { useColors } from "@/lib/theme";
import type { StyleProp, ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Edge } from "react-native-safe-area-context";

// Screens sit below the native header by default, which already covers the top inset.
const defaultEdges: Edge[] = ["right", "bottom", "left"];

export const allEdges: Edge[] = ["top", "right", "bottom", "left"];

export const Screen = ({
  children,
  style,
  edges = defaultEdges,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  edges?: Edge[];
}) => {
  const colors = useColors();

  return (
    <SafeAreaView edges={edges} style={[{ flex: 1, backgroundColor: colors.background, padding: 8 }, style]}>
      {children}
    </SafeAreaView>
  );
};
