import type { AdminAccountingBooksStatus } from "@auction/shop-contracts";
import { describe, expect, it } from "vitest";
import {
  BOOKS_UNAVAILABLE_COPY,
  refreshProblemText,
  toBooksCardModel,
} from "./books-connection-card.vm";

const MANAGED = "Bid admin › Finance › Integrations › Zoho Books";

function status(overrides: Partial<AdminAccountingBooksStatus>): AdminAccountingBooksStatus {
  return {
    legalName: "London Art Exchange Ltd",
    state: "connected",
    connectedAt: "2026-12-02T10:00:00.000Z",
    lastRefreshedAt: "2026-12-10T09:00:00.000Z",
    problemCode: null,
    ...overrides,
  };
}

describe("Books connection card", () => {
  it("says when it was connected and last renewed", () => {
    const model = toBooksCardModel(status({}));
    expect(model).toEqual({
      kind: "ready",
      legalName: "London Art Exchange Ltd",
      badge: { label: "Connected", tone: "success" },
      line: "Connected Wed 2 Dec · last renewed 09:00",
    });
  });

  it("leaves out the renewal until there has been one", () => {
    const model = toBooksCardModel(status({ lastRefreshedAt: null }));
    expect(model.kind === "ready" && model.line).toBe("Connected Wed 2 Dec");
  });

  it("asks Bid admin finance staff to reconnect, in words and never with the code", () => {
    const model = toBooksCardModel(
      status({ state: "needs_reconnecting", problemCode: "zoho_books_invalid_grant" }),
    );
    expect(model).toEqual({
      kind: "ready",
      legalName: "London Art Exchange Ltd",
      badge: { label: "Needs reconnecting", tone: "danger" },
      line: `Zoho no longer accepts the saved sign-in. Access was probably revoked in Zoho. Ask Bid admin finance staff to reconnect it in ${MANAGED}.`,
    });
    expect(refreshProblemText("something_new")).toBe(
      "Zoho refused to renew access to this organisation.",
    );
  });

  it("says documents wait until the company is connected", () => {
    const model = toBooksCardModel(
      status({ state: "not_connected", connectedAt: null, lastRefreshedAt: null }),
    );
    expect(model).toEqual({
      kind: "ready",
      legalName: "London Art Exchange Ltd",
      badge: { label: "Not connected", tone: "neutral" },
      line: `Documents wait until London Art Exchange Ltd is connected in ${MANAGED}.`,
    });
  });

  it("says it could not load when there is no status", () => {
    expect(toBooksCardModel(null)).toEqual({
      kind: "unavailable",
      message: BOOKS_UNAVAILABLE_COPY,
    });
    expect(BOOKS_UNAVAILABLE_COPY).toBe(
      "The Books connection could not be loaded. Try again in a moment.",
    );
  });
});
