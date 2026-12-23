import {
  type DestinationBinding,
  type LegalEntity,
  type TargetMode,
  WRITING_MODES,
} from "@auction/accounting-domain";
import {
  type AccountingPorts,
  type CallBudget,
  TRANSIENT_REJECTION_PREFIXES,
  type ZohoApi,
  type ZohoLogger,
  type ZohoMetrics,
  type ZohoOrgConfigs,
  type ZohoProcessEnvironment,
  type ZohoTokenStore,
  type ZohoTransport,
  assertNoArtOrganisationOutsideProduction,
  booksOrganisationsFor,
  createFetchTransport,
  createZohoBooksAdapter,
  createZohoBooksDryRunAdapter,
  parseBooksDestinationBinding,
  parseOrgConfigs,
  parseZohoBooksConfig,
} from "@auction/accounting-zoho-books";
import type { Redis } from "ioredis";
import { createZohoBooksHttpApi } from "./create-zoho-books-client.js";
import { booksClientNotConfigured, requireBooksConnection } from "./require-books-connection.js";

/** The environment the Books stack reads. Nothing here can turn a write on. */
export interface BooksAccountingEnv {
  /** The per-organisation Books settings, as JSON (`parseOrgConfigs`). Unset: Books is not built. */
  readonly ZOHO_BOOKS_ORG_CONFIG?: string | undefined;
  /**
   * `APP_ENV` of the process. Unset counts as `development`: outside `production` the Art
   * organisation is refused wherever it appears in the settings or the binding.
   */
  readonly APP_ENV?: ZohoProcessEnvironment | undefined;
  /**
   * The Books sign-in the HTTP adapters use (the same values the API's connect flow holds). All
   * three must be set for a request to be sent; when a writing mode is bound and one is missing,
   * its documents are refused with `zoho_books_auth_client_not_configured`.
   */
  readonly ZOHO_BOOKS_CLIENT_ID?: string | undefined;
  readonly ZOHO_BOOKS_CLIENT_SECRET?: string | undefined;
  readonly ZOHO_BOOKS_TOKEN_DEK_KEY?: string | undefined;
  /** Optional; checked strictly (EU hosts, https), default the EU data centre. */
  readonly ZOHO_BOOKS_API_BASE_URL?: string | undefined;
  readonly ZOHO_BOOKS_ACCOUNTS_BASE_URL?: string | undefined;
}

/**
 * What the HTTP adapters of the writing modes are built over. Without it only the dry run is
 * built, so a script that merely checks the settings can never reach Books.
 */
export interface BooksHttpDeps {
  /** Shared by every replica: the daily budget, the rate window and the refresh lock. */
  readonly redis: Redis;
  /** Over `zoho_books_connection`; holds sealed tokens only. */
  readonly tokenStore: ZohoTokenStore;
  /** Default: the real fetch transport (EU Zoho hosts only). Tests pass one aimed at a local stub. */
  readonly transport?: ZohoTransport;
  readonly logger?: ZohoLogger;
  readonly metrics?: ZohoMetrics;
}

/**
 * The Books adapters a sender may use, one per target mode it can serve, and how to tell a passing
 * refusal from a lasting one. A document is only ever handed to the adapter of the mode it was
 * created for; a mode with no adapter here is never claimed.
 */
export interface BooksAccountingAdapters {
  readonly byMode: Readonly<Partial<Record<TargetMode, AccountingPorts>>>;
  /** Where each writing mode may send each product's documents; the sender checks every call. */
  readonly destinations: DestinationBinding;
  readonly transientErrorPrefixes: readonly string[];
  /** The Books organisation of each legal entity, from the settings (finance task keys, notices). */
  readonly organisationIds: Readonly<Partial<Record<LegalEntity, string>>>;
}

/**
 * Builds the Books side of the accounting stack from the environment. The dry run is always built
 * and holds no HTTP client. With `http`, a `test_org` and a `live` adapter are also built for each
 * mode the binding (`organisations`) names organisations for that these settings configure: the
 * real HTTP adapter, behind a write gate that allows writes to exactly those organisations. A mode
 * the binding leaves empty gets no adapter, so nothing is claimed or sent for it. A bound mode
 * whose organisation has no connection, or needs reconnecting, refuses each write with a fixed
 * reason before any request is made (`requireBooksConnection`). Without organisation settings
 * nothing is built and the accounting projector and sender do not run.
 *
 * Throws at start-up when the settings are present but incomplete or not JSON, or disagree with
 * the organisations each mode is bound to, so a broken configuration is found when the worker
 * starts (the whole worker does not start, accounting or not), never on the first invoice.
 */
export function createBooksAccountingAdapters(
  env: BooksAccountingEnv,
  organisations: DestinationBinding = booksOrganisationsFor(env.APP_ENV),
  http?: BooksHttpDeps,
): BooksAccountingAdapters | null {
  const raw = env.ZOHO_BOOKS_ORG_CONFIG?.trim();
  if (!raw) return null;
  // First, on the raw text, so the Art organisation is refused wherever it appears in it.
  assertNoArtOrganisationOutsideProduction(env.APP_ENV, "ZOHO_BOOKS_ORG_CONFIG", raw);
  const protection = { appEnv: env.APP_ENV };
  const orgs = parseOrgConfigs(readJson(raw, "ZOHO_BOOKS_ORG_CONFIG"), protection);
  // The organisation ids per mode live in one place per deployment (`booksOrganisationsFor`: the
  // test table only on `APP_ENV=test`), checked against the organisation settings here; tests
  // pass their own.
  const destinations = parseBooksDestinationBinding(organisations, orgs, protection);
  return {
    byMode: {
      dry_run: createZohoBooksDryRunAdapter({ orgs }),
      ...(http ? httpAdapters({ env, orgs, destinations, http }) : {}),
    },
    destinations,
    transientErrorPrefixes: TRANSIENT_REJECTION_PREFIXES,
    organisationIds: Object.fromEntries(
      Object.entries(orgs).flatMap(([entity, org]) => (org ? [[entity, org.organizationId]] : [])),
    ),
  };
}

/**
 * One HTTP adapter per writing mode that has at least one bound organisation configured in this
 * process. Its write allow-list is those organisations and no others.
 */
function httpAdapters(input: {
  env: BooksAccountingEnv;
  orgs: ZohoOrgConfigs;
  destinations: DestinationBinding;
  http: BooksHttpDeps;
}): Partial<Record<TargetMode, AccountingPorts>> {
  const { env, orgs, destinations, http } = input;
  const configured = new Set(
    Object.values(orgs).flatMap((org) => (org ? [org.organizationId] : [])),
  );
  const built: Partial<Record<TargetMode, AccountingPorts>> = {};
  let shared: { api: ZohoApi; budget: CallBudget } | undefined;
  for (const mode of WRITING_MODES) {
    const organizationIds = [
      ...new Set(Object.values(destinations[mode] ?? {}).filter((id) => configured.has(id))),
    ];
    if (organizationIds.length === 0) continue;
    shared ??= httpApi(env, http);
    built[mode] = createZohoBooksAdapter({
      api: shared.api,
      orgs,
      budget: shared.budget,
      writes: { mode, organizationIds },
      appEnv: env.APP_ENV,
    });
  }
  return built;
}

/** The client over the stored tokens, or one that refuses everything when sign-in is not set up. */
function httpApi(
  env: BooksAccountingEnv,
  http: BooksHttpDeps,
): { api: ZohoApi; budget: CallBudget } {
  const { ZOHO_BOOKS_CLIENT_ID: clientId, ZOHO_BOOKS_CLIENT_SECRET: secret } = env;
  const dekKey = env.ZOHO_BOOKS_TOKEN_DEK_KEY;
  if (!clientId || !secret || !dekKey) {
    return { api: booksClientNotConfigured(), budget: unusedBudget };
  }
  const config = parseZohoBooksConfig({
    ZOHO_BOOKS_CLIENT_ID: clientId,
    ZOHO_BOOKS_CLIENT_SECRET: secret,
    ZOHO_BOOKS_TOKEN_DEK_KEY: dekKey,
    ...(env.ZOHO_BOOKS_API_BASE_URL
      ? { ZOHO_BOOKS_API_BASE_URL: env.ZOHO_BOOKS_API_BASE_URL }
      : {}),
    ...(env.ZOHO_BOOKS_ACCOUNTS_BASE_URL
      ? { ZOHO_BOOKS_ACCOUNTS_BASE_URL: env.ZOHO_BOOKS_ACCOUNTS_BASE_URL }
      : {}),
  });
  const { client, budget } = createZohoBooksHttpApi({
    redis: http.redis,
    config,
    transport:
      http.transport ?? createFetchTransport({ maxResponseBytes: config.maxResponseBytes }),
    tokenStore: http.tokenStore,
    ...(http.logger ? { logger: http.logger } : {}),
    ...(http.metrics ? { metrics: http.metrics } : {}),
  });
  return { api: requireBooksConnection(client, http.tokenStore), budget };
}

/**
 * The budget of an adapter whose api sends nothing, because the sign-in settings are missing. The
 * api refuses every call with `zoho_books_auth_client_not_configured` before any budget is asked,
 * and this one would not stop a call anyway: a call that is refused for its sign-in must never
 * read as "the day's budget is spent" (that raises the budget alert). It counts nothing.
 */
const unusedBudget: CallBudget = {
  consume: () => Promise.resolve({ allowed: true, used: 0, limit: Number.MAX_SAFE_INTEGER }),
};

function readJson(raw: string, name: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`${name} is not valid JSON`);
  }
}
