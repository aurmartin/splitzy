import { act, fireEvent, screen } from "@testing-library/react-native";

type HeaderItem = {
  type: string;
  accessibilityLabel?: string;
  buttonId?: string;
};

// The native header isn't rendered as React views: read and press it through the focused screen's header config.
const getHeader = () => {
  const headers = screen.container.queryAll((node) => node.type === "RNSScreenStackHeaderConfig");
  const header = headers.at(-1);
  if (!header) {
    throw new Error("No native header rendered");
  }
  return { header, items: (header.props.headerRightBarButtonItems ?? []) as HeaderItem[] };
};

const getHeaderTitle = () => getHeader().header.props.title as string | undefined;

const getHeaderItemLabels = () => getHeader().items.map((item) => item.accessibilityLabel);

const pressHeaderButton = async (label: string) => {
  const { header, items } = getHeader();
  const item = items.find((candidate) => candidate.type === "button" && candidate.accessibilityLabel === label);
  if (!item) {
    throw new Error(`No header button labelled "${label}" in ${JSON.stringify(getHeaderItemLabels())}`);
  }
  await act(async () => {
    await fireEvent(header, "pressHeaderBarButtonItem", { nativeEvent: { buttonId: item.buttonId } });
  });
};

export { getHeaderItemLabels, getHeaderTitle, pressHeaderButton };
