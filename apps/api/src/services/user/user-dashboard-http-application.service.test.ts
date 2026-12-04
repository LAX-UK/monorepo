import { PURCHASE_LIST_LIMIT } from "@auction/domain";
import { describe, expect, it, vi } from "vitest";
import { UserDashboardHttpApplicationService } from "./user-dashboard-http-application.service.js";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const bidRow = (bidderId: string) => ({ bid: { id: `bid-${bidderId}`, bidderId }, lot: null });

function build() {
  const listBidsForBuyerAccount = vi.fn(async () => [bidRow("agent-1"), bidRow("owner-1")]);
  const service = new UserDashboardHttpApplicationService({
    userDashboardReadService: { listBidsForBuyerAccount } as never,
    recordPeople: {
      namesFor: vi.fn(async () => new Map([["agent-1", "Tom Whitfield"]])),
    },
  } as never);
  return { service, listBidsForBuyerAccount };
}

describe("listAccountBids", () => {
  it("names who placed each bid for an owner, and narrows to one sale", async () => {
    const { service, listBidsForBuyerAccount } = build();
    const res = await service.listAccountBids({
      userId: "owner-1",
      account: { legalEntityId: ACCOUNT, role: "owner" },
      saleId: "sale-1",
    });
    expect(listBidsForBuyerAccount).toHaveBeenCalledWith(ACCOUNT, null, "sale-1", undefined);
    expect(res.body).toMatchObject({
      data: [
        { placedBy: { userId: "agent-1", name: "Tom Whitfield" } },
        { placedBy: { userId: "owner-1", name: null } },
      ],
    });
  });

  it("reads a buyer agent's own bids and refuses finance", async () => {
    const { service, listBidsForBuyerAccount } = build();
    await service.listAccountBids({
      userId: "agent-1",
      account: { legalEntityId: ACCOUNT, role: "buyer_agent" },
    });
    expect(listBidsForBuyerAccount).toHaveBeenCalledWith(ACCOUNT, "agent-1", undefined, undefined);
    const refused = await service.listAccountBids({
      userId: "fin-1",
      account: { legalEntityId: ACCOUNT, role: "finance" },
    });
    expect(refused.status).toBe(403);
  });
});

describe("purchases list only ended lots", () => {
  function buildPurchases() {
    const list = vi.fn(async () => []);
    const service = new UserDashboardHttpApplicationService({
      lotService: { list },
      paymentBuyerService: {
        listMyPaymentsForBuyerApi: vi.fn(async () => ({ data: [] })),
        listEntityPaymentsForBuyerApi: vi.fn(async () => ({ data: [] })),
      },
      saleService: {},
      mediaUrlResolver: {},
    } as never);
    return { service, list };
  }

  it("never reads an open lot with a provisional leader as a personal purchase", async () => {
    const { service, list } = buildPurchases();
    await service.listPortfolio({ userId: "buyer-1" });
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ winnerId: "buyer-1", statuses: ["ended"] }),
    );
  });

  it("reads as many purchases as the amounts owed add up, for a person and an account", async () => {
    const { service, list } = buildPurchases();
    await service.listPortfolio({ userId: "buyer-1" });
    await service.listAccountPurchases({
      userId: "owner-1",
      account: { legalEntityId: ACCOUNT, role: "owner" },
    });
    expect(list).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ limit: PURCHASE_LIST_LIMIT }),
    );
    expect(list).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ limit: PURCHASE_LIST_LIMIT }),
    );
  });

  it("reads an organisation's purchases with the same rule", async () => {
    const { service, list } = buildPurchases();
    await service.listAccountPurchases({
      userId: "owner-1",
      account: { legalEntityId: ACCOUNT, role: "owner" },
    });
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ buyerLegalEntityId: ACCOUNT, statuses: ["ended"] }),
    );
  });

  it("shows a paid lot as paid when an abandoned attempt is the newest payment row", async () => {
    const payments = [
      { id: "abandoned", lotId: "lot-1", status: "pending", createdAt: "2026-10-03" },
      { id: "paid", lotId: "lot-1", status: "captured", createdAt: "2026-10-02" },
    ];
    const service = new UserDashboardHttpApplicationService({
      lotService: { list: vi.fn(async () => [{ id: "lot-1", saleId: "sale-1", images: [] }]) },
      paymentBuyerService: {
        listMyPaymentsForBuyerApi: vi.fn(async () => ({ data: payments })),
        listEntityPaymentsForBuyerApi: vi.fn(async () => ({ data: payments })),
      },
      saleService: { findByIds: vi.fn(async () => []) },
      mediaUrlResolver: { resolveManyUnique: vi.fn(async () => new Map()) },
      mediaAssetEnricher: undefined,
    } as never);
    const res = await service.listAccountPurchases({
      userId: "owner-1",
      account: { legalEntityId: ACCOUNT, role: "owner" },
    });
    expect(res.body).toMatchObject({ data: [{ payment: { id: "paid", status: "captured" } }] });
  });
});

describe("purchases name the buyer's own win and never the consignor", () => {
  const lot = {
    id: "lot-1",
    saleId: "sale-1",
    status: "ended",
    images: [],
    winnerId: "buyer-1",
    buyerLegalEntityId: ACCOUNT,
    sellerLegalEntityId: "sentinel-consignor-account",
    sellerId: "sentinel-consignor-user",
    deletedByUserId: "sentinel-staff-user",
  };
  const build = () =>
    new UserDashboardHttpApplicationService({
      lotService: { list: vi.fn(async () => [lot]) },
      paymentBuyerService: {
        listMyPaymentsForBuyerApi: vi.fn(async () => ({ data: [] })),
        listEntityPaymentsForBuyerApi: vi.fn(async () => ({ data: [] })),
      },
      saleService: { findByIds: vi.fn(async () => []) },
      mediaUrlResolver: { resolveManyUnique: vi.fn(async () => new Map()) },
      mediaAssetEnricher: undefined,
    } as never);

  const rowOf = (res: { body: unknown }) =>
    (res.body as { data: { lot: Record<string, unknown> }[] }).data[0]?.lot;

  it("on the personal portfolio", async () => {
    const row = rowOf(await build().listPortfolio({ userId: "buyer-1" }));
    expect(row).toMatchObject({ winnerId: "buyer-1" });
    expect(JSON.stringify(row)).not.toContain("sentinel");
  });

  it("on an account's purchases", async () => {
    const row = rowOf(
      await build().listAccountPurchases({
        userId: "owner-1",
        account: { legalEntityId: ACCOUNT, role: "owner" },
      }),
    );
    expect(row).toMatchObject({ buyerLegalEntityId: ACCOUNT });
    expect(JSON.stringify(row)).not.toContain("sentinel");
  });
});

describe("scheduled maximums", () => {
  const row = (userId: string) => ({ maximum: { id: `max-${userId}`, userId }, lot: null });

  function buildMaximums() {
    const listScheduledMaximumsForBuyerAccount = vi.fn(async () => [row("agent-1")]);
    const listScheduledMaximumsForUser = vi.fn(async () => [row("owner-1")]);
    const service = new UserDashboardHttpApplicationService({
      userDashboardReadService: {
        listScheduledMaximumsForBuyerAccount,
        listScheduledMaximumsForUser,
      } as never,
      recordPeople: { namesFor: vi.fn(async () => new Map([["agent-1", "Tom Whitfield"]])) },
    } as never);
    return { service, listScheduledMaximumsForBuyerAccount, listScheduledMaximumsForUser };
  }

  it("reads only the person's own maximums on their own list", async () => {
    const { service, listScheduledMaximumsForUser } = buildMaximums();
    const res = await service.listScheduledMaximums({ userId: "owner-1" });
    expect(listScheduledMaximumsForUser).toHaveBeenCalledWith("owner-1", undefined);
    expect(res.body).toMatchObject({ data: [{ maximum: { userId: "owner-1" } }] });
  });

  it("shows an owner every member's maximums and names who left each", async () => {
    const { service, listScheduledMaximumsForBuyerAccount } = buildMaximums();
    const res = await service.listAccountScheduledMaximums({
      userId: "owner-1",
      account: { legalEntityId: ACCOUNT, role: "owner" },
    });
    expect(listScheduledMaximumsForBuyerAccount).toHaveBeenCalledWith(
      ACCOUNT,
      null,
      undefined,
      undefined,
    );
    expect(res.body).toMatchObject({
      data: [{ placedBy: { userId: "agent-1", name: "Tom Whitfield" } }],
    });
  });

  it("limits a buyer agent to their own and refuses finance", async () => {
    const { service, listScheduledMaximumsForBuyerAccount } = buildMaximums();
    await service.listAccountScheduledMaximums({
      userId: "agent-1",
      account: { legalEntityId: ACCOUNT, role: "buyer_agent" },
    });
    expect(listScheduledMaximumsForBuyerAccount).toHaveBeenCalledWith(
      ACCOUNT,
      "agent-1",
      undefined,
      undefined,
    );
    const refused = await service.listAccountScheduledMaximums({
      userId: "fin-1",
      account: { legalEntityId: ACCOUNT, role: "finance" },
    });
    expect(refused.status).toBe(403);
  });
});
