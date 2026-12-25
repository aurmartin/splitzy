import { digest, getRandomValues } from "expo-crypto";

// React Native has no WebCrypto: without it, supabase-js draws the PKCE verifier from Math.random and sends it unhashed.
if (!globalThis.crypto) {
  Object.assign(globalThis, { crypto: { getRandomValues, subtle: { digest } } });
}
