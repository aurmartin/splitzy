import { testSession } from "@/test/session";
import { PostgrestError } from "@supabase/supabase-js";

const { MAX_ROWS, SupabaseConnector } =
  jest.requireActual<typeof import("@/lib/supabase-connector")>("@/lib/supabase-connector");

jest.spyOn(SupabaseConnector.prototype, "selectSingle").mockResolvedValue({
  data: null,
  error: new PostgrestError({
    message: "Cannot coerce the result to a single JSON object",
    details: "The result contains 0 rows",
    hint: "",
    code: "PGRST116",
  }),
  count: null,
  status: 406,
  statusText: "Not Acceptable",
  success: false,
});

jest.spyOn(SupabaseConnector.prototype, "pullChanges").mockResolvedValue({
  data: { cursor: "1", systemIdentifier: "1", groups: [], expenses: [] },
  error: null,
});

jest.spyOn(SupabaseConnector.prototype, "selectVisibleGroupIds").mockResolvedValue({
  data: [],
  error: null,
});

jest.spyOn(SupabaseConnector.prototype, "selectGroupWithExpenses").mockResolvedValue({
  data: { group: null, expenses: [] },
  error: null,
});

jest.spyOn(SupabaseConnector.prototype, "insert").mockResolvedValue({
  data: null,
  error: null,
  success: true,
  count: 0,
  status: 200,
  statusText: "OK",
});

jest.spyOn(SupabaseConnector.prototype, "update").mockResolvedValue({
  data: { id: "updated-row" },
  error: null,
  success: true,
  count: 0,
  status: 200,
  statusText: "OK",
});

jest.spyOn(SupabaseConnector.prototype, "leaveGroup").mockResolvedValue({
  data: null,
  error: null,
  success: true,
  count: 0,
  status: 204,
  statusText: "No Content",
});

jest.spyOn(SupabaseConnector.prototype, "signOut").mockResolvedValue();

jest.spyOn(SupabaseConnector.prototype, "deleteAccount").mockResolvedValue();

jest.spyOn(SupabaseConnector.prototype, "signInWithOtp").mockResolvedValue({
  error: null,
  data: { user: null, session: null },
});

jest.spyOn(SupabaseConnector.prototype, "hasLocalSession").mockReturnValue(true);

jest.spyOn(SupabaseConnector.prototype, "getSession").mockResolvedValue({
  data: { session: testSession },
  error: null,
});

jest.spyOn(SupabaseConnector.prototype, "setSession").mockResolvedValue({
  data: { user: null, session: null },
  error: null,
});

jest.spyOn(SupabaseConnector.prototype, "exchangeCode").mockResolvedValue({
  data: { user: testSession.user, session: testSession },
  error: null,
});

jest.spyOn(SupabaseConnector.prototype, "startRealtime").mockImplementation(() => {});

jest.spyOn(SupabaseConnector.prototype, "stopRealtime").mockResolvedValue();

export { MAX_ROWS, SupabaseConnector };
