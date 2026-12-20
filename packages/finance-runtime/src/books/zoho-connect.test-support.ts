import { ZohoBooksTokenSealer } from "@auction/accounting-zoho-books";
import {
  FakeClock,
  FakeZohoAccountsHost,
  RecordingLogger,
  TEST_CLIENT_SECRET,
  TEST_DEK_KEY,
  testConfig,
} from "@auction/accounting-zoho-books/testing";
import { ZohoBooksConnectService } from "./zoho-books-connect.service.js";
import type {
  ZohoConnectionRecord,
  ZohoConnectionRegistry,
  ZohoConnectionSummary,
} from "./zoho-connection-registry.js";
import type { ZohoConnectIntent, ZohoOAuthStateStore } from "./zoho-oauth-state-store.js";

export const REDIRECT_URI = "https://test.lax.example/admin/finance/accounting/books-callback";
export const BID_ORG = "20121345788";
export const ART_ORG = "20111816759";

/** States that expire on the (fake) clock, as Redis keys do. */
export class InMemoryZohoOAuthStateStore implements ZohoOAuthStateStore {
  readonly entries = new Map<string, { intent: ZohoConnectIntent; expiresAtMs: number }>();
  constructor(private readonly clock: FakeClock) {}

  async put(state: string, intent: ZohoConnectIntent, ttlSeconds: number): Promise<void> {
    this.entries.set(state, { intent, expiresAtMs: this.clock.now() + ttlSeconds * 1000 });
  }

  async take(state: string): Promise<ZohoConnectIntent | null> {
    const entry = this.entries.get(state);
    this.entries.delete(state);
    return entry && entry.expiresAtMs > this.clock.now() ? entry.intent : null;
  }
}

export class InMemoryZohoConnectionRegistry implements ZohoConnectionRegistry {
  readonly records = new Map<string, ZohoConnectionRecord>();
  failing = false;

  async connect(
    record: ZohoConnectionRecord,
  ): Promise<{ replacedOrganizationIds: readonly string[] }> {
    if (this.failing) throw new Error("registry down");
    const replacedOrganizationIds: string[] = [];
    for (const other of [...this.records.values()]) {
      if (
        other.legalEntity === record.legalEntity &&
        other.organizationId !== record.organizationId
      ) {
        this.records.delete(other.organizationId);
        replacedOrganizationIds.push(other.organizationId);
      }
    }
    this.records.set(record.organizationId, record);
    return { replacedOrganizationIds };
  }

  async list(): Promise<readonly ZohoConnectionSummary[]> {
    return [...this.records.values()].map((r) => ({
      organizationId: r.organizationId,
      organizationName: r.organizationName,
      legalEntity: r.legalEntity,
      connectedByUserId: r.connectedByUserId,
      connectedAt: null,
      lastRefreshedAt: null,
      status: "healthy" as const,
      lastRefreshErrorCode: null,
    }));
  }

  async disconnect(organizationId: string): Promise<boolean> {
    return this.records.delete(organizationId);
  }
}

export function buildConnectHarness(
  options: {
    appEnv?: string | undefined;
    withholdRefreshToken?: boolean;
    newState?: () => string;
    newCodeVerifier?: () => string;
  } = {},
) {
  const config = testConfig();
  const clock = new FakeClock();
  const zoho = new FakeZohoAccountsHost({
    clientId: config.clientId,
    clientSecret: TEST_CLIENT_SECRET,
    redirectUri: REDIRECT_URI,
    organisations: [
      { organization_id: BID_ORG, name: "Test Bid Organisation" },
      { organization_id: ART_ORG, name: "Protected Art Organisation" },
    ],
    ...(options.withholdRefreshToken ? { withholdRefreshToken: true } : {}),
  });
  const states = new InMemoryZohoOAuthStateStore(clock);
  const registry = new InMemoryZohoConnectionRegistry();
  const logger = new RecordingLogger();
  const sealer = ZohoBooksTokenSealer.fromKey(TEST_DEK_KEY);
  const service = new ZohoBooksConnectService({
    config,
    redirectUri: REDIRECT_URI,
    appEnv: "appEnv" in options ? options.appEnv : "test",
    sealer,
    transport: zoho,
    clock,
    states,
    registry,
    logger,
    ...(options.newState ? { newState: options.newState } : {}),
    ...(options.newCodeVerifier ? { newCodeVerifier: options.newCodeVerifier } : {}),
  });
  return { service, zoho, states, registry, logger, sealer, clock, config };
}

/** The `state` in a consent URL, as the browser would carry it to Zoho and back. */
export function stateOf(consentUrl: string): string {
  return new URL(consentUrl).searchParams.get("state") ?? "";
}

/** The PKCE challenge in a consent URL: what Zoho would bind the code to. */
export function challengeOf(consentUrl: string): string {
  return new URL(consentUrl).searchParams.get("code_challenge") ?? "";
}
