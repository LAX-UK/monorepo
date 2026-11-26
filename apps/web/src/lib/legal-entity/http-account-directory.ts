import { isBearerUnavailableError } from "@/lib/data/http/bearer-unavailable-error";
import { legalEntitySummarySchema } from "@/lib/data/http/legal-entities.schema";
import type { LegalEntitySummary } from "@auction/types";
import { z } from "zod";
import type {
  AccountDirectory,
  AccountsLookup,
  AccountsUnavailableReason,
  ViewedAccount,
} from "./account-directory";
import type { AccountsCache } from "./accounts-cache";

/** What the directory asks of the fetcher beyond a plain request. */
export type ApiFetchInit = RequestInit & {
  /**
   * Gives up on the API after this long, counted from when the request is sent (not from when
   * the session's token was asked for).
   */
  timeoutMs: number;
  /** Told whether a token went out and how long getting it took. */
  observeBearer: (read: { tokenSent: boolean; tokenWaitMs: number }) => void;
};

/** Sends a request to the Bid API as the signed-in person; throws `BearerUnavailableError` without a token. */
export type ApiFetcher = (path: string, init: ApiFetchInit) => Promise<Response>;

export type HttpAccountDirectoryOptions = {
  fetcher: ApiFetcher;
  /** Shared per-session memory; with no `sessionKey` nothing is cached. */
  cache: AccountsCache;
  /** Identifies the signed-in session (never the raw token); `null` turns caching off. */
  sessionKey: string | null;
  /** Gives up on a slow API after this long. */
  timeoutMs?: number;
  /** Wait before the one retry after a 429 when the API names no `Retry-After`. */
  retryDelayMs?: number;
  /** Longest wait honoured from `Retry-After`; a page never stalls for longer. */
  maxRetryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
};

const DEFAULT_TIMEOUT_MS = 5_000;
const DEFAULT_RETRY_DELAY_MS = 250;
const DEFAULT_MAX_RETRY_DELAY_MS = 1_000;

/**
 * Answers worth one more try: the API asking us to slow down (429), and its own account not
 * being ready yet (503, as on the first reads after a sign-in).
 */
const RETRIED_STATUSES: ReadonlySet<number> = new Set([429, 503]);

const membershipsBodySchema = z.object({ data: z.array(legalEntitySummarySchema) });

const viewedAccountBodySchema = z.object({
  data: z.object({
    id: z.string(),
    displayName: z.string(),
    kind: z.string(),
    subkind: z.string(),
    status: z.string(),
    membership: z
      .object({
        role: z.string(),
        isPrimaryAdmin: z.boolean(),
        isImpersonation: z.boolean().optional(),
        impersonationExpiresAt: z.string().optional(),
      })
      .optional(),
  }),
});

/** How a read went, for the log line a failed one leaves. Holds no personal data. */
type Timing = { tokenSent: boolean | null; tokenWaitMs: number | null; fetchMs: number };

type Attempt = (
  | { ok: true; response: Response }
  | { ok: false; reason: AccountsUnavailableReason }
) & { timing: Timing };

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Seconds from a `Retry-After` header, as milliseconds; `null` when absent or a date. */
function retryAfterMs(response: Response): number | null {
  const raw = response.headers.get("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1_000 : null;
}

/** `AbortSignal.timeout` rejects with a `DOMException`, which is not always an `Error`. */
function isTimeout(error: unknown): boolean {
  const name =
    typeof error === "object" && error !== null ? (error as { name?: unknown }).name : null;
  return name === "TimeoutError" || name === "AbortError";
}

/**
 * `GET /legal-entities/me` over HTTP: one short-lived cached answer per session, one retry
 * after a 429 or 503 (waiting as the API asks, within a cap), and every failure reported as a typed
 * outage instead of an empty list. An empty list would read as "this person has no
 * organisations" and drop them into their personal account.
 */
export class HttpAccountDirectory implements AccountDirectory {
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: HttpAccountDirectoryOptions) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async listMine(options: { mustInclude?: string | null } = {}): Promise<AccountsLookup> {
    const { cache, sessionKey } = this.options;
    if (!sessionKey) return this.fetchAccounts(options.mustInclude);
    return cache.getOrLoad(sessionKey, options.mustInclude, () =>
      this.fetchAccounts(options.mustInclude),
    );
  }

  async findViewedAccount(accountId: string): Promise<ViewedAccount | null> {
    const attempt = await this.fetchOnce(`/legal-entities/${encodeURIComponent(accountId)}`);
    if (!attempt.ok || !attempt.response.ok) return null;
    const parsed = viewedAccountBodySchema.safeParse(
      await attempt.response.json().catch(() => null),
    );
    const detail = parsed.success ? parsed.data.data : null;
    if (!detail?.membership?.isImpersonation) return null;
    return {
      account: {
        id: detail.id,
        displayName: detail.displayName,
        kind: detail.kind as LegalEntitySummary["kind"],
        subkind: detail.subkind as LegalEntitySummary["subkind"],
        status: detail.status as LegalEntitySummary["status"],
        role: detail.membership.role as LegalEntitySummary["role"],
        isPrimaryAdmin: detail.membership.isPrimaryAdmin,
        isImpersonation: true,
      },
      expiresAtIso: detail.membership.impersonationExpiresAt ?? null,
    };
  }

  private async fetchAccounts(mustInclude?: string | null): Promise<AccountsLookup> {
    const attempt = await this.fetchWithOneRetry("/legal-entities/me");
    if (!attempt.ok) return this.failed(attempt.reason, attempt, null, mustInclude);
    if (!attempt.response.ok) {
      return this.failed("server_error", attempt, await errorCodeOf(attempt.response), mustInclude);
    }

    const parsed = membershipsBodySchema.safeParse(await attempt.response.json().catch(() => null));
    // The API always gives a person their own account; none at all is a failure, not an answer.
    if (!parsed.success || parsed.data.data.length === 0) {
      return this.failed("server_error", attempt, "unreadable_body", mustInclude);
    }
    const accounts: readonly LegalEntitySummary[] = parsed.data.data;
    return { ok: true, accounts };
  }

  /** Leaves one structured line saying why the accounts could not be read; no ids, no names. */
  private failed(
    reason: AccountsUnavailableReason,
    attempt: Attempt,
    code: string | null,
    mustInclude: string | null | undefined,
  ): AccountsLookup {
    console.warn(
      JSON.stringify({
        event: "accounts_unavailable",
        reason,
        upstreamStatus: attempt.ok ? attempt.response.status : null,
        upstreamCode: code,
        tokenSent: attempt.timing.tokenSent,
        tokenWaitMs: attempt.timing.tokenWaitMs,
        fetchMs: attempt.timing.fetchMs,
        browserChoicePresent: Boolean(mustInclude),
      }),
    );
    return { ok: false, reason };
  }

  private async fetchWithOneRetry(path: string): Promise<Attempt> {
    const first = await this.fetchOnce(path);
    if (!first.ok || !RETRIED_STATUSES.has(first.response.status)) return first;
    const wait = Math.min(retryAfterMs(first.response) ?? this.retryDelayMs, this.maxRetryDelayMs);
    await this.sleep(wait);
    const second = await this.fetchOnce(path);
    if (second.ok && second.response.status === 429)
      return { ok: false, reason: "rate_limited", timing: second.timing };
    return second;
  }

  private async fetchOnce(path: string): Promise<Attempt> {
    const startedAt = Date.now();
    const timing: Timing = { tokenSent: null, tokenWaitMs: null, fetchMs: 0 };
    const finish = () => {
      timing.fetchMs = Date.now() - startedAt - (timing.tokenWaitMs ?? 0);
      return timing;
    };
    try {
      const response = await this.options.fetcher(path, {
        cache: "no-store",
        timeoutMs: this.timeoutMs,
        observeBearer: (read) => {
          timing.tokenSent = read.tokenSent;
          timing.tokenWaitMs = read.tokenWaitMs;
        },
      });
      return { ok: true, response, timing: finish() };
    } catch (error) {
      const reason = isBearerUnavailableError(error)
        ? "token_unavailable"
        : isTimeout(error)
          ? "timeout"
          : "network";
      return { ok: false, reason, timing: finish() };
    }
  }
}

/** The API's own error code from a failed answer, when it gave one; never the body itself. */
async function errorCodeOf(response: Response): Promise<string | null> {
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: unknown; error?: unknown } | null;
  const code = body?.code ?? body?.error;
  return typeof code === "string" && code.length <= 64 ? code : null;
}
