import { SESSION_REQUIRED_CODE, TOKEN_REPLACEABLE_CODES } from "@auction/identity-contracts";
import { readRejectionCode, sendWithKeyRetry } from "@auction/identity-rp";
import {
  type LaxMoneyEntryV1,
  type LaxPortfolioItemV1,
  parseLaxMoneyResponse,
  parseLaxPortfolioResponse,
} from "@auction/lax-ecosystem";
import {
  PORTFOLIO_SOURCES,
  PORTFOLIO_SOURCE_DESCRIPTORS,
  type PortfolioSourceId,
  type SourceResult,
  type SourceResults,
} from "../domain/portfolio-sources";
import type {
  PortfolioGateway,
  ResourceTokenProvider,
  SessionHandle,
} from "../ports/portfolio-gateway";
import { withDeadline } from "./with-deadline";

/** A product that does not answer in this time is reported unavailable; the page must not hang on it. */
export const PRODUCT_READ_TIMEOUT_MS = 4_000;

/** The 401 codes an API sends, the only values a log line may carry from a response body. */
const LOGGABLE_REJECTION_CODES: readonly string[] = [
  ...TOKEN_REPLACEABLE_CODES,
  SESSION_REQUIRED_CODE,
];

/** The 401 body's `code` when it is one of the API's known codes; otherwise `other` or `none`. */
async function loggableRejectionCode(response: Response): Promise<string | undefined> {
  if (response.status !== 401) return undefined;
  const code = await readRejectionCode(response);
  if (code === null) return "none";
  return LOGGABLE_REJECTION_CODES.includes(code) ? code : "other";
}

type ParsedBody<Row> = { rows: readonly Row[]; partial?: boolean | undefined } | null;

/**
 * Calls each product's portfolio routes with its own audience-bound token, in parallel. A source
 * the environment does not offer is `not_offered`. Every failure of an offered one (no URL
 * configured, token refused, timeout, error status, body off-contract) becomes
 * `unavailable` for that product alone; nothing is logged beyond the product and a reason, and
 * never a token or a body.
 */
export function createProductPortfolioGateway(deps: {
  /** The sources this environment offers; any other reads as `not_offered`, without a call. */
  offered: readonly PortfolioSourceId[];
  apiUrls: Partial<Record<PortfolioSourceId, string>>;
  tokens: ResourceTokenProvider;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): PortfolioGateway {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? PRODUCT_READ_TIMEOUT_MS;

  async function readOne<Row>(
    source: PortfolioSourceId,
    handle: SessionHandle,
    pathOf: (descriptor: (typeof PORTFOLIO_SOURCE_DESCRIPTORS)[PortfolioSourceId]) => string,
    parse: (body: unknown) => ParsedBody<Row>,
  ): Promise<SourceResult<Row>> {
    if (!deps.offered.includes(source)) return { status: "not_offered" };
    const descriptor = PORTFOLIO_SOURCE_DESCRIPTORS[source];
    const baseUrl = deps.apiUrls[source];
    // An offered source with no URL is a misconfiguration, so it is reported as an outage.
    if (!baseUrl) {
      console.warn("account_portfolio_source_unconfigured", { source });
      return { status: "unavailable" };
    }
    // Outside the deadline callback so the catch below can say whether the fresh exchange ran.
    let replayed = false;
    try {
      return await withDeadline(timeoutMs, async (signal) => {
        // The cached token can outlive its signing key or expiry. The product says so with a
        // dedicated 401 code, and that rejection comes before any handler runs, so one read with
        // a freshly exchanged token is safe. Every other failure is not retried.
        const { response } = await sendWithKeyRetry({
          resource: { token: await deps.tokens.tokenFor(handle, descriptor.resource) },
          refresh: async () => {
            replayed = true;
            return {
              token: await deps.tokens.tokenFor(handle, descriptor.resource, { fresh: true }),
            };
          },
          send: (resource) =>
            fetchImpl(`${baseUrl}${pathOf(descriptor)}`, {
              headers: { Authorization: `Bearer ${resource?.token}`, Accept: "application/json" },
              cache: "no-store",
              signal,
            }),
        });
        if (!response.ok) {
          const code = await loggableRejectionCode(response);
          console.warn("account_portfolio_source_failed", {
            source,
            status: response.status,
            ...(code ? { code } : {}),
            replayed,
          });
          return { status: "unavailable" } as const;
        }
        const parsed = parse(await response.json());
        if (!parsed) {
          console.warn("account_portfolio_source_failed", { source, reason: "off_contract" });
          return { status: "unavailable" } as const;
        }
        return { status: "ok", rows: parsed.rows, partial: parsed.partial === true } as const;
      });
    } catch (error) {
      console.warn("account_portfolio_source_failed", {
        source,
        reason: error instanceof Error ? error.message : "unknown",
        replayed,
      });
      return { status: "unavailable" };
    }
  }

  async function readAll<Row>(
    handle: SessionHandle,
    pathOf: (descriptor: (typeof PORTFOLIO_SOURCE_DESCRIPTORS)[PortfolioSourceId]) => string,
    parse: (body: unknown) => ParsedBody<Row>,
  ): Promise<SourceResults<Row>> {
    const results = await Promise.all(
      PORTFOLIO_SOURCES.map((source) => readOne(source, handle, pathOf, parse)),
    );
    return Object.fromEntries(
      PORTFOLIO_SOURCES.map((source, index) => [source, results[index]]),
    ) as SourceResults<Row>;
  }

  return {
    readPortfolio: (handle) =>
      readAll<LaxPortfolioItemV1>(
        handle,
        (descriptor) => descriptor.portfolioPath,
        (body) => {
          const parsed = parseLaxPortfolioResponse(body);
          return parsed && { rows: parsed.items, partial: parsed.partial };
        },
      ),
    readMoney: (handle) =>
      readAll<LaxMoneyEntryV1>(
        handle,
        (descriptor) => descriptor.moneyPath,
        (body) => {
          const parsed = parseLaxMoneyResponse(body);
          return parsed && { rows: parsed.entries, partial: parsed.partial };
        },
      ),
  };
}
