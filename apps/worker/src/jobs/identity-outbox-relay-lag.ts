/** How long the relay may trail the outbox before someone is told. */
export const RELAY_LAG_ALERT_AFTER_MS = 5 * 60_000;

/** While it keeps lagging, how often the alert repeats. */
export const RELAY_LAG_REPEAT_ALERT_EVERY_MS = 30 * 60_000;

export type RelayLagVerdict = {
  /** How long rows have waited without the cursor moving, in milliseconds; zero when caught up. */
  lagMs: number;
  lagging: boolean;
  /** True when this check should raise (or raise again) the alert. */
  alert: boolean;
};

export type RelayLagWatch = {
  assess(stalledSince: Date | null): RelayLagVerdict;
};

/**
 * Judges whether the relay has stalled. Rows waiting longer than the threshold with the cursor not
 * moving means the
 * relay is stuck behind a writer, failing, or not running, which nothing else would show: the
 * events it carries (a new account, a merge, an erasure) simply do not arrive. The alert is raised
 * once and then repeated at a slower pace, and starts again after the relay has caught up.
 */
export function createRelayLagWatch(options: {
  now: () => Date;
  alertAfterMs?: number;
  repeatAlertEveryMs?: number;
}): RelayLagWatch {
  const alertAfterMs = options.alertAfterMs ?? RELAY_LAG_ALERT_AFTER_MS;
  const repeatEveryMs = options.repeatAlertEveryMs ?? RELAY_LAG_REPEAT_ALERT_EVERY_MS;
  let lastAlertAt: number | null = null;

  return {
    assess(stalledSince) {
      const now = options.now().getTime();
      const lagMs = stalledSince ? Math.max(0, now - stalledSince.getTime()) : 0;
      const lagging = lagMs > alertAfterMs;
      if (!lagging) {
        lastAlertAt = null;
        return { lagMs, lagging, alert: false };
      }
      const due = lastAlertAt === null || now - lastAlertAt >= repeatEveryMs;
      if (due) lastAlertAt = now;
      return { lagMs, lagging, alert: due };
    },
  };
}
