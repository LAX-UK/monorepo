import { Sentry } from "@auction/observability";
import type { AppLogger } from "../lib/logger.js";

/** The message the Sentry alert rule matches on for a Books connection change that was not audited. */
export const BOOKS_CONNECTION_AUDIT_FAILED = "books_connection.audit_failed";

/**
 * A connect or disconnect went through but its audit row did not. Logged at error and sent to
 * Sentry, every one grouped as one issue; only the event name and the organisation id are
 * recorded, never a token or a request.
 */
export function createBooksConnectionAuditFailureAlert(
  log: Pick<AppLogger, "error">,
): (event: string, organizationId: string) => void {
  return (event, organizationId) => {
    log.error({ event, organizationId }, BOOKS_CONNECTION_AUDIT_FAILED);
    Sentry.captureMessage(BOOKS_CONNECTION_AUDIT_FAILED, {
      level: "error",
      tags: { alert: BOOKS_CONNECTION_AUDIT_FAILED, event },
      fingerprint: [BOOKS_CONNECTION_AUDIT_FAILED, event],
      extra: { organizationId },
    });
  };
}
