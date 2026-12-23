import { describe, expect, it } from "vitest";
import {
  BOOKS_INTEGRATION_PATH,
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
const BID_ENTITY = {
  legalEntity: "london_auction_xchange",
  legalName: "London Auction Xchange LTD",
} as const;
const ART_ENTITY = {
  legalEntity: "london_art_exchange",
  legalName: "London Art Exchange Ltd",
} as const;
/** The management read: both companies. */
const status = (connections: BooksConnectionDto[], configured = true): BooksStatusDto => ({
  configured,
  entities: [BID_ENTITY, ART_ENTITY],
  connections,
});
/** Bid admin's read: its company only, and the connections the server limited to it. */
const bidStatus = (connections: BooksConnectionDto[]): BooksStatusDto => ({
  configured: true,
  entities: [BID_ENTITY],
  connections,
});

function rows(model: ReturnType<typeof toBooksCardModel>) {
  if (model.kind !== "ready") throw new Error("expected a ready card");
  return model.rows;
}

describe("toBooksCardModel", () => {
  it("shows both entities as not connected when nothing is stored", () => {
    const model = toBooksCardModel({
      status: status([]),
      forbidden: false,
      manage: true,
    });
    expect(rows(model).map((r) => [r.entity, r.state])).toEqual([
      ["london_auction_xchange", "not_connected"],
      ["london_art_exchange", "not_connected"],
    ]);
  });

  it("shows a healthy connection against its own entity only", () => {
    const [first, second] = rows(
      toBooksCardModel({
        status: status([bid]),
        forbidden: false,
        manage: true,
      }),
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
        manage: true,
      }),
    );
    expect(first?.state).toBe("refresh_failing");
    expect(first?.problem).not.toContain("zoho_books_invalid_grant");
    expect(refreshProblemText("something_new")).toBe(
      "Zoho refused to renew access to this organisation.",
    );
  });

  it("is read only without the permission to act, and empty on a 403", () => {
    const viewer = toBooksCardModel({
      status: status([bid]),
      forbidden: false,
      manage: false,
    });
    expect(viewer).toMatchObject({ kind: "ready", canManage: false });
    expect(
      toBooksCardModel({
        status: null,
        forbidden: true,
        manage: false,
      }),
    ).toEqual({
      kind: "no_permission",
    });
  });

  it("reports an unreachable service without rows", () => {
    expect(
      toBooksCardModel({
        status: null,
        forbidden: false,
        manage: true,
      }).kind,
    ).toBe("unavailable");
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
      manage: true,
    });
    if (model.kind !== "ready") throw new Error("expected a ready card");
    expect(model.orphans.map((o) => o.organisationId)).toEqual(["20000000009", "20000000010"]);
    expect(model.orphans[0]?.reason).toMatch(/not linked to a company/i);
    expect(model.orphans[1]?.reason).toMatch(/same company/i);
    // An orphan never fills the company's own row.
    expect(model.rows.every((r) => r.state === "not_connected")).toBe(true);
  });

  it("asks a person who cannot manage to ask someone who can manage Books connections", () => {
    const model = toBooksCardModel({
      status: null,
      forbidden: true,
      manage: false,
    });
    expect(model).toEqual({ kind: "no_permission" });
    expect(BOOKS_NO_PERMISSION_COPY).toContain("Ask someone who can manage Books connections.");
  });
});

describe("toBooksCardModel for Bid admin's Accounting page", () => {
  const accounting = (connections: BooksConnectionDto[], manage = true) =>
    toBooksCardModel({
      status: bidStatus(connections),
      forbidden: false,
      manage,
      managedAt: BOOKS_INTEGRATION_PATH,
    });

  it("has one row per company the server names, titled with the name it gives", () => {
    const model = accounting([bid]);
    if (model.kind !== "ready") throw new Error("expected a ready card");
    expect(model.rows.map((r) => [r.entity, r.title])).toEqual([
      ["london_auction_xchange", "London Auction Xchange LTD"],
    ]);
    expect(model.orphans).toEqual([]);
    expect(JSON.stringify(model)).not.toMatch(/Art Exchange|london_art_exchange/);
  });

  it("lists a company with no connection as not connected", () => {
    const model = accounting([]);
    if (model.kind !== "ready") throw new Error("expected a ready card");
    expect(model.rows.map((r) => [r.entity, r.state])).toEqual([
      ["london_auction_xchange", "not_connected"],
    ]);
  });

  it("only reports status, and links to where connections are managed for someone who may open it", () => {
    const model = accounting([bid]);
    if (model.kind !== "ready") throw new Error("expected a ready card");
    expect(model.canManage).toBe(false);
    expect(model.managedElsewhere).toEqual({ href: BOOKS_INTEGRATION_PATH });
    const viewer = accounting([bid], false);
    if (viewer.kind !== "ready") throw new Error("expected a ready card");
    expect(viewer.managedElsewhere).toEqual({ href: null });
  });

  it("describes what the card shows without repeating the company's name, which its row carries", () => {
    const model = accounting([bid]);
    if (model.kind !== "ready") throw new Error("expected a ready card");
    expect(model.description).not.toContain("London Auction Xchange");
    expect(model.description).not.toContain("Art Exchange");
  });
});

describe("toBooksCardModel description while Books sign-in is not set up", () => {
  it("does not ask for an organisation ID that cannot be used yet", () => {
    const model = toBooksCardModel({
      status: status([], false),
      forbidden: false,
      manage: true,
    });
    if (model.kind !== "ready") throw new Error("expected a ready card");
    expect(model.description).not.toContain("Enter the organisation ID");
    expect(model.description).toContain("not set up");
    const set = toBooksCardModel({ status: status([]), forbidden: false, manage: true });
    if (set.kind !== "ready") throw new Error("expected a ready card");
    expect(set.description).toContain("Enter the organisation ID");
  });
});

describe("toBooksCardModel for Finance › Zoho Books", () => {
  it("lists both companies with their product, and the connections that belong to none", () => {
    const stray: BooksConnectionDto = {
      ...bid,
      organizationId: "20000000009",
      legalEntity: null,
      orphan: true,
    };
    const model = toBooksCardModel({
      status: status([bid, stray]),
      forbidden: false,
      manage: true,
    });
    if (model.kind !== "ready") throw new Error("expected a ready card");
    expect(model.rows.map((r) => r.title)).toEqual([
      "Bid · London Auction Xchange LTD",
      "Shop and Art · London Art Exchange Ltd",
    ]);
    expect(model.orphans.map((o) => o.organisationId)).toEqual(["20000000009"]);
    expect(model.canManage).toBe(true);
    expect(model.managedElsewhere).toBeNull();
  });
});
