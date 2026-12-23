import type { Logger } from "pino";
import { Gauge, type Registry } from "prom-client";
import { safeRefusalCode } from "../crm/crm-gateway-error.js";

/**
 * Why Zoho refused a call for lack of access, read from the status and Zoho's error code only.
 * `scope_missing`: the refresh token was not granted the OAuth scope the endpoint needs; a new
 * token is needed, refreshing the current one never helps. `no_permission`: the token has the
 * scope but the integration user's Zoho profile may not read the module.
 */
export type ZohoAccessRefusal = "scope_missing" | "no_permission";

/** Zoho's codes for a token without the endpoint's scope. */
const SCOPE_CODES = new Set(["OAUTH_SCOPE_MISMATCH", "INVALID_OAUTHSCOPE"]);
const PERMISSION_CODES = new Set(["NO_PERMISSION"]);

/**
 * Classifies a 401 or 403 from Zoho CRM. Null for any other status, and for a 401 that is an
 * ordinary expired or invalid token (which a refresh fixes). Only Zoho's error code is read; the
 * message and the rest of the body are ignored.
 */
export function classifyZohoAccessRefusal(
  status: number,
  bodyText: string,
): ZohoAccessRefusal | null {
  if (status !== 401 && status !== 403) return null;
  const code = readCode(bodyText);
  if (code && SCOPE_CODES.has(code)) return "scope_missing";
  if (code && PERMISSION_CODES.has(code)) return "no_permission";
  return null;
}

function readCode(bodyText: string): string | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null) return undefined;
  const code = safeRefusalCode((parsed as { code?: unknown }).code);
  return code;
}

/** 1 while the worker has seen Zoho refuse a call for a scope the token lacks, 0 once it works. */
export const zohoMissingScopeGauge = new Gauge({
  name: "auction_worker_zoho_missing_scope",
  help: "Zoho OAuth scopes the worker's refresh token lacks, by scope and refusal",
  labelNames: ["scope", "refusal"] as const,
});

export function bindZohoScopeMetrics(reg: Registry): void {
  reg.registerMetric(zohoMissingScopeGauge);
}

/** What the worker's readiness shows for one refused scope. */
export type ZohoMissingScope = {
  scope: string;
  refusal: ZohoAccessRefusal;
  /** What was calling Zoho, e.g. `artwork_images`. */
  caller: string;
  since: string;
};

/** Long enough that a nightly pass over every Product makes one call per scope, not one each. */
const DEFAULT_HOLD_MS = 15 * 60_000;

/**
 * Remembers which Zoho OAuth scopes Zoho has refused in this process, so the failure is loud once
 * and cheap after: one warning naming the scope per hold period, a gauge and the readiness body
 * for operators, and callers skip the endpoint for the hold period instead of calling Zoho again
 * for every record. A later success for the scope clears it. Never sees or logs a token.
 */
export class ZohoScopeHealth {
  private readonly refused = new Map<string, ZohoMissingScope & { untilMs: number }>();
  private readonly now: () => number;
  private readonly holdMs: number;

  constructor(private readonly deps: { log: Logger; now?: () => number; holdMs?: number }) {
    this.now = deps.now ?? Date.now;
    this.holdMs = deps.holdMs ?? DEFAULT_HOLD_MS;
  }

  /** True while a recent refusal says calling with this scope would fail again. */
  isHeld(scope: string): boolean {
    const entry = this.refused.get(scope);
    return entry !== undefined && this.now() < entry.untilMs;
  }

  recordRefused(scope: string, refusal: ZohoAccessRefusal, caller: string): void {
    const nowMs = this.now();
    const previous = this.refused.get(scope);
    this.refused.set(scope, {
      scope,
      refusal,
      caller,
      since: previous?.since ?? new Date(nowMs).toISOString(),
      untilMs: nowMs + this.holdMs,
    });
    zohoMissingScopeGauge.set({ scope, refusal }, 1);
    this.deps.log.warn(
      { alert: "zoho_scope_missing", scope, refusal, caller },
      refusal === "scope_missing"
        ? `Zoho refused the call: the OAuth refresh token lacks the ${scope} scope; grant it and generate a new refresh token`
        : `Zoho refused the call: the integration user's profile may not use ${scope}; check its permissions in Zoho`,
    );
  }

  recordGranted(scope: string): void {
    const entry = this.refused.get(scope);
    if (!entry) return;
    this.refused.delete(scope);
    zohoMissingScopeGauge.set({ scope, refusal: entry.refusal }, 0);
    this.deps.log.info({ scope, caller: entry.caller }, "zoho_scope_granted");
  }

  /** Every scope Zoho has refused and not yet accepted since, for readiness. */
  missingScopes(): ZohoMissingScope[] {
    return [...this.refused.values()].map(({ untilMs: _untilMs, ...rest }) => rest);
  }
}
