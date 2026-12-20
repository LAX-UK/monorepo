import { describe, expect, it } from "vitest";
import {
  type BooksConnectionDto,
  type BooksStatusDto,
  refreshProblemText,
  toBooksCardModel,
} from "./books-connection.vm";

const bid: BooksConnectionDto = {
  organizationId: "20121345788",
  organizationName: "London Auction Xchange (test)",
  legalEntity: "london_auction_xchange",
  connectedBy: { id: "u1", name: "Sam Finance" },
  connectedAt: "2026-12-01T10:00:00.000Z",
  lastRefreshedAt: "2026-12-20T09:00:00.000Z",
  status: "healthy",
  lastRefreshErrorCode: null,
};
const status = (connections: BooksConnectionDto[], configured = true): BooksStatusDto => ({
  configured,
  connections,
});

function rows(model: ReturnType<typeof toBooksCardModel>) {
  if (model.kind !== "ready") throw new Error("expected a ready card");
  return model.rows;
}

describe("toBooksCardModel", () => {
  it("shows both entities as not connected when nothing is stored", () => {
    const model = toBooksCardModel({ status: status([]), forbidden: false, canAct: true });
    expect(rows(model).map((r) => [r.entity, r.state])).toEqual([
      ["london_auction_xchange", "not_connected"],
      ["london_art_exchange", "not_connected"],
    ]);
  });

  it("shows a healthy connection against its own entity only", () => {
    const [first, second] = rows(
      toBooksCardModel({ status: status([bid]), forbidden: false, canAct: true }),
    );
    expect(first?.state).toBe("connected");
    expect(first?.connectedBy).toBe("Sam Finance");
    expect(second?.state).toBe("not_connected");
  });

  it("shows a refresh that fails in words, never the raw code", () => {
    const [first] = rows(
      toBooksCardModel({
        status: status([
          { ...bid, status: "needs_reauth", lastRefreshErrorCode: "zoho_books_invalid_grant" },
        ]),
        forbidden: false,
        canAct: true,
      }),
    );
    expect(first?.state).toBe("refresh_failing");
    expect(first?.problem).not.toContain("zoho_books_invalid_grant");
    expect(refreshProblemText("something_new")).toBe(
      "Zoho refused to renew access to this organisation.",
    );
  });

  it("is read only without the permission to act, and empty on a 403", () => {
    const viewer = toBooksCardModel({ status: status([bid]), forbidden: false, canAct: false });
    expect(viewer).toMatchObject({ kind: "ready", canManage: false });
    expect(toBooksCardModel({ status: null, forbidden: true, canAct: false })).toEqual({
      kind: "no_permission",
    });
  });

  it("reports an unreachable service without rows", () => {
    expect(toBooksCardModel({ status: null, forbidden: false, canAct: true }).kind).toBe(
      "unavailable",
    );
  });
});
