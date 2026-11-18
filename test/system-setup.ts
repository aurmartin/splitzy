import { System } from "@/lib/system";
import { clearDatabase, createDatabase } from "@/test/test-utils";

let system: System;

beforeEach(async () => {
  clearDatabase(system.db);
});

beforeAll(() => {
  system = new System(createDatabase());
});

afterAll(async () => {
  await system.dispose();
});

export { system };
