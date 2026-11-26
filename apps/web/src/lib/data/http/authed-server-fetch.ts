import "server-only";

import { buildAuthedSsrHeaders } from "@/lib/data/http/server-request-headers";
import { getServerApiBase } from "./hc-server";
import { isReplayableBody, sendWithSsrKeyRetry } from "./ssr-key-retry.server";

export type AuthedServerFetchInit = RequestInit & {
  /** Skip auto-attaching `X-Legal-Entity-Id` from the acting cookie (e.g. when
   * you pass an explicit header via {@link authedServerFetch} from
   * `authed-fetch.server` or entity-scoped server actions). */
  skipActingLegalEntityHeader?: boolean;
  /** Override the API origin for issuer-hosted Better Auth endpoints. */
  baseUrl?: string;
  /** Fail with `BearerUnavailableError` rather than send the request without the session's token. */
  requireBearer?: boolean;
  /**
   * Gives up on the API after this long, counted from when the request is sent: the wait for the
   * session's token is bounded on its own, so a slow token never uses up the request's time.
   */
  timeoutMs?: number;
  /** Told how the token read went (whether one was sent, how long it took). */
  observeBearer?: (read: { tokenSent: boolean; tokenWaitMs: number }) => void;
};

/** Cookie-authenticated `fetch` for Server Components and Server Actions.
 *
 * Forwards session cookies, SSR `Origin` (for API verify-origin), and by default
 * `X-Legal-Entity-Id` from the acting-entity cookie.
 */
export async function authedServerFetch(
  path: string,
  init?: AuthedServerFetchInit,
): Promise<Response> {
  const {
    skipActingLegalEntityHeader,
    baseUrl,
    requireBearer,
    timeoutMs,
    observeBearer,
    ...fetchInit
  } = init ?? {};
  const headerOpts: Parameters<typeof buildAuthedSsrHeaders>[0] = {};
  if (skipActingLegalEntityHeader !== undefined) {
    headerOpts.skipActingLegalEntityHeader = skipActingLegalEntityHeader;
  }
  if (fetchInit.headers !== undefined) {
    headerOpts.init = fetchInit.headers;
  }
  if (requireBearer) headerOpts.requireBearer = true;
  if (observeBearer) headerOpts.observeBearer = observeBearer;
  return sendWithSsrKeyRetry({
    buildHeaders: (rejected) =>
      buildAuthedSsrHeaders(
        rejected === undefined ? headerOpts : { ...headerOpts, rejectedBearer: rejected },
      ),
    send: (headers) =>
      fetch(`${baseUrl ?? getServerApiBase()}${path}`, {
        ...fetchInit,
        ...(timeoutMs !== undefined ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
        cache: fetchInit.cache ?? "no-store",
        headers,
        credentials: "include",
      }),
    replayable: isReplayableBody(fetchInit.body),
  });
}

const VIEW_SESSION_REFUSALS = new Set([
  "impersonation_session_expired",
  "invalid_impersonation_session",
]);

/** A 403 that says the staff "view as client" session is over: the page shows that, not another account. */
async function isViewSessionRefusal(res: Response): Promise<boolean> {
  try {
    const body = (await res.clone().json()) as { code?: unknown; error?: unknown };
    return VIEW_SESSION_REFUSALS.has(String(body.code ?? body.error));
  } catch {
    return false;
  }
}

/** Refetch without acting-entity header when the first response is 403 (but not for an ended view session). */
export async function authedServerFetchWithEntityFallback(
  path: string,
  init?: AuthedServerFetchInit,
): Promise<Response> {
  let res = await authedServerFetch(path, init);
  if (res.status === 403 && !(await isViewSessionRefusal(res))) {
    res = await authedServerFetch(path, {
      ...init,
      skipActingLegalEntityHeader: true,
    });
  }
  return res;
}
