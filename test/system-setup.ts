import { System } from "@/lib/system";
import { clearDatabase, createDatabase } from "@/test/test-utils";

let system: System;

beforeEach(async () => {
  clearDatabase(system.db);
});

beforeAll(async () => {
  system = new System(createDatabase());
  await system.initializeMigrations();
});

afterAll(async () => {
  await system.dispose();
});

export { system };
