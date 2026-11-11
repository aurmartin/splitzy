import { act, screen } from "@testing-library/react-native";

type ToolbarItem = {
  title?: string;
  accessibilityLabel?: string;
  onSelected?: () => void;
};

const getToolbarItems = () =>
  screen.container
    .queryAll((node) => typeof node.type === "string" && typeof node.props.onSelected === "function")
    .map((node) => node.props as ToolbarItem);

const getToolbarItemLabels = () => getToolbarItems().map((item) => item.accessibilityLabel ?? item.title);

const pressToolbarButton = async (label: string) => {
  const item = getToolbarItems().find((candidate) => (candidate.accessibilityLabel ?? candidate.title) === label);
  if (!item?.onSelected) {
    throw new Error(`No toolbar button labelled "${label}" in ${JSON.stringify(getToolbarItemLabels())}`);
  }
  await act(async () => {
    item.onSelected?.();
  });
};

export { getToolbarItemLabels, pressToolbarButton };
