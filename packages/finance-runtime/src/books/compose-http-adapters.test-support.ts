import { type TransportRequest, ZohoBooksTokenSealer } from "@auction/accounting-zoho-books";
import {
  BID_ORG_ID,
  InMemoryTokenStore,
  SHOP_ORG_ID,
  SimulatedBooks,
  TEST_DEK_KEY,
  TEST_REFRESH_TOKEN,
  rawOrgSettings,
  testOrgConfigs,
} from "@auction/accounting-zoho-books/testing";
import type { Redis } from "ioredis";
import { vi } from "vitest";

export { BID_ORG_ID, SHOP_ORG_ID };

/** Organisation settings for both legal entities, all declared `environment`. */
export function orgConfig(environment: "test" | "live"): string {
  const raw = rawOrgSettings() as Record<string, Record<string, unknown>>;
  return JSON.stringify(
    Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, { ...v, environment }])),
  );
}

/** Sign-in settings that parse; nothing here is a real credential. */
export const SIGN_IN = {
  ZOHO_BOOKS_CLIENT_ID: "1000.CLIENTIDFORTESTS",
  ZOHO_BOOKS_CLIENT_SECRET: "client-secret-for-tests-only",
  ZOHO_BOOKS_TOKEN_DEK_KEY: TEST_DEK_KEY,
} as const;

/** Redis that grants every call: the rate script answers 0 (a slot), the budget script allows. */
export function allowingRedis(): Redis {
  const evalScript = vi.fn((_script: string, _keys: number, key: string) =>
    Promise.resolve(key.startsWith("zoho_books:rate:") ? 0 : [1, 1]),
  );
  return { eval: evalScript, set: vi.fn(() => Promise.resolve("OK")) } as unknown as Redis;
}

/** A token store holding a healthy connection for each organisation named. */
export async function connectedStore(...organizationIds: string[]): Promise<InMemoryTokenStore> {
  const store = new InMemoryTokenStore();
  const sealer = ZohoBooksTokenSealer.fromKey(TEST_DEK_KEY);
  for (const id of organizationIds) await store.saveConnection(id, sealer.seal(TEST_REFRESH_TOKEN));
  return store;
}

/** The simulated Books answering for both fixture organisations; no network. */
export function simulatedBooks(): SimulatedBooks {
  return new SimulatedBooks(testOrgConfigs());
}

/** Organisation ids of the API requests a transport saw, to prove where sends went. */
export function organisationsReached(requests: readonly TransportRequest[]): string[] {
  return [
    ...new Set(
      requests.flatMap((r) => {
        const id = new URL(r.url).searchParams.get("organization_id");
        return id ? [id] : [];
      }),
    ),
  ];
}
