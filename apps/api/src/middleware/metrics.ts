import { sharedJwksCounters } from "@auction/identity-contracts";
import { createMiddleware } from "hono/factory";
import { Counter, Histogram, Registry, collectDefaultMetrics } from "prom-client";

export const metricsRegistry = new Registry();

collectDefaultMetrics({ register: metricsRegistry, prefix: "auction_api_" });

const httpDuration = new Histogram({
  name: "auction_api_http_request_duration_seconds",
  help: "API HTTP request duration in seconds",
  labelNames: ["method", "route", "status"] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [metricsRegistry],
});

const httpRequests = new Counter({
  name: "auction_api_http_requests_total",
  help: "API HTTP requests total",
  labelNames: ["method", "route", "status"] as const,
  registers: [metricsRegistry],
});
/** Counters for money-path alerting (Prometheus / Grafana). */
const moneyPathEvents = new Counter({
  name: "auction_api_money_path_events_total",
  help: "Money-path events (payouts, Stripe webhooks, clawback signals)",
  labelNames: ["event"] as const,
  registers: [metricsRegistry],
});

/**
 * What the bid amount guard decided (bid limits design, "Analytics and logging"): a confirmation
 * asked for or accepted, a refusal at the ceiling, a maximum capped, or what shadow mode would
 * have asked. The shadow count is the evidence for switching confirmation on.
 */
const bidAmountGuardTotal = new Counter({
  name: "auction_api_bid_amount_guard_total",
  help: "Bid amount guard outcomes by channel",
  labelNames: ["outcome", "channel"] as const,
  registers: [metricsRegistry],
});

export function recordBidAmountGuardOutcome(outcome: string, channel: string): void {
  bidAmountGuardTotal.inc({ outcome, channel });
}

const suspensionSignOutFailures = new Counter({
  name: "auction_api_suspension_sign_out_failures_total",
  help: "Suspended accounts that could not be signed out; the suspension itself stands",
  registers: [metricsRegistry],
});

export function recordSuspensionSignOutFailure(): void {
  suspensionSignOutFailures.inc();
}

/** Totals from the shared JWKS holders this process verifies tokens with, summed across issuers. */
export function jwksEventTotals(): { fetch_failed: number; served_stale: number } {
  const totals = { fetch_failed: 0, served_stale: 0 };
  for (const counters of Object.values(sharedJwksCounters())) {
    totals.fetch_failed += counters.fetchFailures;
    totals.served_stale += counters.staleServes;
  }
  return totals;
}

new Counter({
  name: "auction_api_jwks_events_total",
  help: "Signing key set fetch failures (fetch_failed) and answers served from a key set that could not be refreshed within the failure cooldown (served_stale); not every answer older than the cache TTL, and not the request whose own background refresh failed",
  labelNames: ["event"] as const,
  registers: [metricsRegistry],
  collect() {
    this.reset();
    for (const [event, total] of Object.entries(jwksEventTotals())) this.inc({ event }, total);
  },
});

export function recordMoneyPathEvent(event: string): void {
  moneyPathEvents.inc({ event });
}

function routeLabel(path: string): string {
  if (path.startsWith("/api/auth/")) return "/api/auth/*";
  if (path.startsWith("/webhooks/")) return "/webhooks/*";
  if (path.startsWith("/.well-known/")) return "/.well-known/*";
  if (path === "/lots" || path.startsWith("/lots/")) return "/lots/*";
  if (path === "/sales" || path.startsWith("/sales/")) return "/sales/*";
  if (path.startsWith("/bids")) return "/bids/*";
  const [first] = path.split("/").filter(Boolean);
  return first ? `/${first}/*` : "/";
}

export function createMetricsMiddleware() {
  return createMiddleware(async (c, next) => {
    const end = httpDuration.startTimer();
    await next();
    const labels = {
      method: c.req.method,
      route: routeLabel(c.req.path),
      status: String(c.res.status),
    };
    end(labels);
    httpRequests.inc(labels);
  });
}

export async function renderMetrics(): Promise<string> {
  return metricsRegistry.metrics();
}
