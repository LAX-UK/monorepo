import { AUTOMATIC_PAYOUTS_OFF } from "@auction/finance-runtime";
import type pino from "pino";

const DEFAULT_INTERNAL_CRON_TIMEOUT_MS = 120_000;

/** The proxy answers 502 or 504 while no API pod can take the request, for example mid-rollout. */
const GATEWAY_UNAVAILABLE_STATUSES: ReadonlySet<number> = new Set([502, 504]);

/** Wait a little and ask again, for jobs that are safe to repeat (see the job's own doc). */
export type GatewayRetry = { retries: number; delayMs: number };

export const DEFAULT_GATEWAY_RETRY: GatewayRetry = { retries: 2, delayMs: 15_000 };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The API could not be reached or answered with a gateway error (typically mid-deploy). Only
 * thrown when the caller opts in with `transientAsWarning`; the caller owns the retry policy.
 */
export class TransientCronError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TransientCronError";
  }
}

/** The API answered 409 with a refusal code: the job was declined on purpose, not held up by a lock. */
export class InternalCronRefusedError extends Error {
  constructor(
    readonly path: string,
    readonly reason: string,
  ) {
    super(`${path.replace(/\//g, "_")}_refused:${reason}`);
    this.name = "InternalCronRefusedError";
  }
}

const REFUSAL_CODES: ReadonlySet<string> = new Set([AUTOMATIC_PAYOUTS_OFF]);

function refusalReason(responseText: string): string | null {
  try {
    const body = JSON.parse(responseText) as { error?: unknown } | null;
    const code = body?.error;
    return typeof code === "string" && REFUSAL_CODES.has(code) ? code : null;
  } catch {
    return null;
  }
}

const TRANSIENT_CONNECTION_CODES: ReadonlySet<string> = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "UND_ERR_SOCKET",
]);

/**
 * True for connection reset/refused style failures (not timeouts), looking through `cause`.
 * `classifyDeliveryError` is not reused: it also treats timeouts as retryable (a timeout here must
 * stay a reported error) and does not walk undici's `cause` chain.
 */
export function isTransientConnectionError(err: unknown): boolean {
  for (let e: unknown = err, depth = 0; e && depth < 3; depth++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string" && TRANSIENT_CONNECTION_CODES.has(code)) return true;
    e = (e as { cause?: unknown }).cause;
  }
  return false;
}

export type PostInternalCronJobResult =
  | {
      ok: true;
      outcome: "completed" /** The API's JSON answer, when it sent one. */;
      body?: unknown;
    }
  | { ok: true; outcome: "deferred"; reason: "settlement_already_running" | "resource_locked" }
  | { ok: true; outcome: "skipped"; reason: "cron_not_configured" };

/** POST to an API `/internal/jobs/*` endpoint guarded by `X-Cron-Secret`. */
export async function postInternalCronJob(opts: {
  apiBaseUrl: string;
  cronSecret: string;
  path: string;
  log: pino.Logger;
  /** Optional JSON body (defaults to `{}`). */
  body?: Record<string, unknown>;
  /** When true, HTTP 409 is treated as deferred lock contention (not a hard failure). */
  treat409AsSuccess?: boolean;
  /** Abort the request after this many milliseconds (default 120s). */
  timeoutMs?: number;
  /**
   * Repeat the request when the proxy has no API pod to send it to (502 or 504). Only for
   * idempotent jobs; the next scheduled run repeats them anyway, so this just avoids a failed
   * run during a rollout. Omit for jobs that must not run twice.
   */
  gatewayRetry?: GatewayRetry;
  /**
   * Throw {@link TransientCronError} (logged as a warning, not an error) for gateway errors
   * (502/504 after any retries; 503 stays the `cron_not_configured` skip) and connection reset/refused. For frequent ticks where the
   * next run is the retry.
   */
  transientAsWarning?: boolean;
  /** Replaceable in tests. */
  wait?: (ms: number) => Promise<void>;
}): Promise<PostInternalCronJobResult> {
  const base = opts.apiBaseUrl.replace(/\/$/, "");
  const url = `${base}/internal/jobs/${opts.path.replace(/^\//, "")}`;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_INTERNAL_CRON_TIMEOUT_MS;
  const wait = opts.wait ?? sleep;
  const retry = opts.gatewayRetry ?? { retries: 0, delayMs: 0 };
  const send = async (): Promise<Response> => {
    try {
      return await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Cron-Secret": opts.cronSecret,
        },
        body: JSON.stringify(opts.body ?? {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (opts.transientAsWarning && isTransientConnectionError(err)) {
        opts.log.warn({ url, err: message }, `${opts.path} connection failed (transient)`);
        throw new TransientCronError(`${opts.path.replace(/\//g, "_")}_failed:connection`);
      }
      opts.log.error({ url, timeoutMs, err: message }, `${opts.path} request timed out or failed`);
      throw new Error(`${opts.path.replace(/\//g, "_")}_failed:timeout`);
    }
  };
  let res = await send();
  for (
    let attempt = 1;
    attempt <= retry.retries && GATEWAY_UNAVAILABLE_STATUSES.has(res.status);
    attempt++
  ) {
    opts.log.warn(
      { url, status: res.status, attempt, delayMs: retry.delayMs },
      "internal_cron_gateway_unavailable_retrying",
    );
    await wait(retry.delayMs);
    res = await send();
  }
  if (opts.transientAsWarning && GATEWAY_UNAVAILABLE_STATUSES.has(res.status)) {
    opts.log.warn({ url, status: res.status }, `${opts.path} gateway unavailable (transient)`);
    throw new TransientCronError(`${opts.path.replace(/\//g, "_")}_failed:${res.status}`);
  }
  if (res.status === 503) {
    opts.log.warn({ url }, `${opts.path} skipped (API reports cron_not_configured)`);
    return { ok: true, outcome: "skipped", reason: "cron_not_configured" };
  }
  // A 409 can be a held lock or a refusal; the refusal is never treated as success.
  const conflictText = res.status === 409 ? await res.text() : null;
  const refusal = conflictText === null ? null : refusalReason(conflictText);
  if (refusal) {
    opts.log.error({ url, path: opts.path, reason: refusal }, "internal_cron_refused");
    throw new InternalCronRefusedError(opts.path, refusal);
  }
  if (opts.treat409AsSuccess && res.status === 409) {
    const reason =
      opts.path === "bulk-payout-settlement"
        ? ("settlement_already_running" as const)
        : ("resource_locked" as const);
    opts.log.warn(
      { url, path: opts.path, status: res.status, reason },
      "internal_cron_deferred_lock_contention",
    );
    return { ok: true, outcome: "deferred", reason };
  }
  if (!res.ok) {
    const text = conflictText ?? (await res.text());
    opts.log.error({ status: res.status, body: text, url }, `${opts.path} request failed`);
    throw new Error(`${opts.path.replace(/\//g, "_")}_failed:${res.status}`);
  }
  const body = await parsedJsonBody(res);
  return body === undefined
    ? { ok: true, outcome: "completed" }
    : { ok: true, outcome: "completed", body };
}

async function parsedJsonBody(res: Response): Promise<unknown> {
  try {
    return JSON.parse(await res.text());
  } catch {
    return undefined;
  }
}
