import { cleanDatabase, deleteLeftovers } from "@/test/integration/supabase";

beforeAll(async () => {
  await deleteLeftovers();
});

afterEach(async () => {
  await cleanDatabase();
});
