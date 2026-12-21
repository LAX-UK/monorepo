import { beforeEach, describe, expect, it, vi } from "vitest";

const sentry = vi.hoisted(() => ({ captureMessage: vi.fn() }));
vi.mock("@auction/observability", () => ({ Sentry: sentry }));

const { BOOKS_CONNECTION_AUDIT_FAILED, createBooksConnectionAuditFailureAlert } = await import(
  "./books-connection-audit-alerts.js"
);

describe("the Books connection audit failure alert", () => {
  beforeEach(() => sentry.captureMessage.mockClear());

  it("logs at error and sends one grouped Sentry message, with ids only", () => {
    const log = { error: vi.fn() };
    createBooksConnectionAuditFailureAlert(log)("books_connection.connected", "20121345788");
    expect(log.error).toHaveBeenCalledWith(
      { event: "books_connection.connected", organizationId: "20121345788" },
      BOOKS_CONNECTION_AUDIT_FAILED,
    );
    expect(sentry.captureMessage).toHaveBeenCalledWith(BOOKS_CONNECTION_AUDIT_FAILED, {
      level: "error",
      tags: { alert: BOOKS_CONNECTION_AUDIT_FAILED, event: "books_connection.connected" },
      fingerprint: [BOOKS_CONNECTION_AUDIT_FAILED, "books_connection.connected"],
      extra: { organizationId: "20121345788" },
    });
  });
});
