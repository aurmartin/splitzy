import ProtectedLayout from "@/app/protected/_layout";
import { SnackBarProvider } from "@/components/snack-bar";
import { SystemProvider } from "@/components/system-provider";
import type { Database } from "@/lib/db/schema";
import { authStorageTable, syncStateTable, tables } from "@/lib/db/schema";
import type { System } from "@/lib/system";
import { render } from "@testing-library/react-native";
import type { RenderOptions } from "@testing-library/react-native";
import BetterSqliteDatabase from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import type { RenderRouterOptions } from "expo-router/testing-library";
import { renderRouter } from "expo-router/testing-library";
import React from "react";
import type { ReactElement } from "react";

const AllTheProviders = ({ children, system }: { children: ReactElement; system: System | null }) => {
  return (
    <SnackBarProvider>
      {system !== null ? <SystemProvider system={system}>{children}</SystemProvider> : children}
    </SnackBarProvider>
  );
};

const customRender = (ui: ReactElement, system: System | null, options?: Omit<RenderOptions, "wrapper">) => {
  const wrapper = ({ children }: { children: ReactElement }) => (
    <AllTheProviders system={system}>{children}</AllTheProviders>
  );

  return render(ui, { wrapper, ...options });
};

type RouterContext = Record<string, () => ReactElement>;

const customRenderRouter = (context: RouterContext, system: System, options?: Omit<RenderRouterOptions, "wrapper">) => {
  const wrapper = ({ children }: { children: ReactElement }) => (
    <AllTheProviders system={system}>{children}</AllTheProviders>
  );

  return renderRouter({ "/protected/_layout": ProtectedLayout, ...context }, { ...options, wrapper });
};

const createDatabase = (filename = ":memory:") => {
  const db = new BetterSqliteDatabase(filename);
  return drizzle(db, { schema: tables });
};

const clearDatabase = (db: Database) => {
  db.delete(authStorageTable).run();
  db.delete(tables.groups).run();
  db.delete(tables.expenses).run();
  db.delete(tables.syncQueue).run();
  db.delete(syncStateTable).run();
};

export * from "@testing-library/react-native";
export { clearDatabase, createDatabase, customRender as render, customRenderRouter as renderRouter };
