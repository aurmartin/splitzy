import { createHash } from "node:crypto";
import type { SupabaseConnector } from "@/lib/supabase-connector";
import { System } from "@/lib/system";
import { testSession } from "@/test/session";
import { createDatabase } from "@/test/test-utils";

jest.unmock("@/lib/supabase-connector");

it("gives up on a request Supabase never answers", async () => {
  const timeout = jest.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort(new Error("Timed out")));
  const fetch = jest.spyOn(globalThis, "fetch").mockImplementation(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        if (init?.signal?.aborted) {
          reject(init.signal.reason);
        }
      }),
  );

  try {
    const { error } = await new System(createDatabase()).supabaseConnector.pullChanges();

    expect(error?.message).toContain("Timed out");
  } finally {
    timeout.mockRestore();
    fetch.mockRestore();
  }
});

describe("sign-in link", () => {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

  const refusal = (status: number, code: string) =>
    new Response(JSON.stringify({ code: status, error_code: code, msg: code }), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  let fetch: jest.SpyInstance;
  let connector: SupabaseConnector;

  const lastBody = () => JSON.parse(fetch.mock.lastCall[1].body);

  beforeEach(() => {
    fetch = jest
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (url) =>
        json(String(url).includes("/token") ? { ...testSession, expires_in: 3600 } : {}),
      );
    connector = new System(createDatabase()).supabaseConnector;
  });

  afterEach(() => fetch.mockRestore());

  it("signs in the device that requested it", async () => {
    await connector.signInWithOtp("alice@example.test");
    const { code_challenge, code_challenge_method } = lastBody();
    expect(code_challenge_method).toBe("s256");

    const { data, error } = await connector.exchangeCode("code");

    expect(error).toBeNull();
    expect(data.session?.access_token).toBe(testSession.access_token);
    expect(createHash("sha256").update(lastBody().code_verifier).digest("base64url")).toBe(code_challenge);
  });

  it("signs out locally even when the server cannot revoke the session", async () => {
    await connector.signInWithOtp("alice@example.test");
    await connector.exchangeCode("code");
    expect(connector.hasLocalSession()).toBe(true);
    fetch.mockRejectedValueOnce(new TypeError("Network request failed"));

    await connector.signOut();

    expect(fetch.mock.lastCall[0]).toContain("/logout?scope=local");
    expect(connector.hasLocalSession()).toBe(false);
  });

  it("is refused on another device", async () => {
    const { data, error } = await connector.exchangeCode("code");

    expect(error?.name).toBe("AuthPKCECodeVerifierMissingError");
    expect(data.session).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("can be tried again after a network error", async () => {
    await connector.signInWithOtp("alice@example.test");
    fetch.mockRejectedValueOnce(new TypeError("The network connection was lost."));

    expect((await connector.exchangeCode("code")).error?.name).toBe("AuthRetryableFetchError");
    expect((await connector.exchangeCode("code")).error).toBeNull();
  });

  it("still works after a new link couldn't be requested", async () => {
    await connector.signInWithOtp("alice@example.test");
    const { code_challenge } = lastBody();
    fetch.mockResolvedValueOnce(refusal(429, "over_email_send_rate_limit"));

    expect((await connector.signInWithOtp("alice@example.test")).error?.code).toBe("over_email_send_rate_limit");
    expect((await connector.exchangeCode("code")).error).toBeNull();
    expect(createHash("sha256").update(lastBody().code_verifier).digest("base64url")).toBe(code_challenge);
  });

  it("still works after the link of another request was refused", async () => {
    await connector.signInWithOtp("alice@example.test");
    fetch.mockResolvedValueOnce(refusal(400, "bad_code_verifier"));

    expect((await connector.exchangeCode("old-code")).error?.code).toBe("bad_code_verifier");
    expect((await connector.exchangeCode("code")).error).toBeNull();
  });
});
