import { describe, expect, it } from "vitest";
import {
  BOOKS_NO_PERMISSION_COPY,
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
  orphan: false,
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

  it("lists a row with no company, or a second row for one, as an orphan with a way to remove it", () => {
    const stray: BooksConnectionDto = {
      ...bid,
      organizationId: "20000000009",
      organizationName: null,
      legalEntity: null,
      orphan: true,
    };
    const duplicate: BooksConnectionDto = {
      ...bid,
      organizationId: "20000000010",
      orphan: true,
    };
    const model = toBooksCardModel({
      status: status([stray, duplicate]),
      forbidden: false,
      canAct: true,
    });
    if (model.kind !== "ready") throw new Error("expected a ready card");
    expect(model.orphans.map((o) => o.organisationId)).toEqual(["20000000009", "20000000010"]);
    expect(model.orphans[0]?.reason).toMatch(/not linked to a company/i);
    expect(model.orphans[1]?.reason).toMatch(/same company/i);
    // An orphan never fills the company's own row.
    expect(model.rows.every((r) => r.state === "not_connected")).toBe(true);
  });

  it("asks a person who cannot manage to ask a finance administrator", () => {
    const model = toBooksCardModel({ status: null, forbidden: true, canAct: false });
    expect(model).toEqual({ kind: "no_permission" });
    expect(BOOKS_NO_PERMISSION_COPY).toContain(
      "Ask a finance administrator to connect or disconnect an organisation.",
    );
  });
});
