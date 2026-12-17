import NetInfo from "@react-native-community/netinfo";
import { Env } from "@/lib/env";

export const configureReachability = () => {
  NetInfo.configure({
    reachabilityUrl: `${Env.SUPABASE_URL}/auth/v1/health`,
    reachabilityMethod: "GET",
    reachabilityHeaders: { apikey: Env.SUPABASE_ANON_KEY },
    reachabilityTest: (response) => Promise.resolve(response.status === 200),
    useNativeReachability: false,
  });
};
