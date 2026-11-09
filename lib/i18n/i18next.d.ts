import "i18next";
import type en from "./locales/en.json";

declare module "i18next" {
  // Augmenting a library type only works through interface declaration merging.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface CustomTypeOptions {
    resources: { translation: typeof en };
  }
}
