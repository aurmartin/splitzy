import { Env } from "@/lib/env";
import { configureReachability } from "@/lib/network";
import NetInfo from "@react-native-community/netinfo";
import type { NetInfoConfiguration } from "@react-native-community/netinfo";

describe("configureReachability", () => {
  it("checks the internet reachability against Supabase", async () => {
    configureReachability();

    expect(NetInfo.configure).toHaveBeenCalledWith(
      expect.objectContaining({
        reachabilityUrl: `${Env.SUPABASE_URL}/auth/v1/health`,
        reachabilityMethod: "GET",
        useNativeReachability: false,
      }),
    );

    const { reachabilityTest } = jest.mocked(NetInfo.configure).mock.calls[0][0] as NetInfoConfiguration;
    await expect(reachabilityTest(new Response(null, { status: 200 }))).resolves.toBe(true);
    await expect(reachabilityTest(new Response(null, { status: 502 }))).resolves.toBe(false);
  });
});
