import { beforeEach, describe, expect, it, vi } from "vitest";

const { getList, getAttention } = vi.hoisted(() => ({ getList: vi.fn(), getAttention: vi.fn() }));
vi.mock("@/lib/data/http/admin.server", () => ({ getAdminSalesList: getList }));
vi.mock("@/lib/data/http/atg.server", () => ({ getAtgAttention: getAttention }));

const { salesListController } = await import("./sales-list-controller");

async function requestFor(search: Record<string, string>) {
  await salesListController.fetch(salesListController.parseQuery(search));
  return getList.mock.calls.at(-1)?.[0];
}

describe("salesListController", () => {
  beforeEach(() => {
    getList.mockReset();
    getAttention.mockReset();
    getList.mockResolvedValue([]);
  });

  it("asks for a state staff see, so a sale ATG runs is listed by what ATG reports", async () => {
    expect(await requestFor({ lifecycle: "live" })).toMatchObject({ staffState: "live" });
    expect(await requestFor({ lifecycle: "upcoming" })).toMatchObject({ staffState: "upcoming" });
    expect(await requestFor({ status: "draft" })).toMatchObject({ staffState: "draft" });
    expect(await requestFor({ status: "cancelled" })).toMatchObject({ staffState: "cancelled" });
  });

  it("never asks for the stored status, which says Draft for a sale ATG runs", async () => {
    expect(await requestFor({ lifecycle: "live" })).not.toHaveProperty("status");
  });

  it("lists closed and settled sales in the ended state, split by settlement", async () => {
    expect(await requestFor({ lifecycle: "closed" })).toMatchObject({
      staffState: "ended",
      settlementStatus: "unsettled",
    });
    expect(await requestFor({ lifecycle: "settled" })).toMatchObject({
      staffState: "ended",
      settlementStatus: "settled",
    });
  });

  it("keeps the setup view to drafts that need setup", async () => {
    expect(await requestFor({ lens: "setup" })).toMatchObject({
      staffState: "draft",
      needsSetup: true,
    });
  });

  describe("an ATG attention item", () => {
    const attention = (ids: string[]) => ({
      status: "ok" as const,
      attention: {
        ready_to_close: { count: 0, saleIds: [] },
        not_confirmed: { count: 0, saleIds: [] },
        changed_on_atg: { count: ids.length, saleIds: ids },
        no_lots_sent: { count: 0, saleIds: [] },
      },
    });

    it("lists exactly the sales it names, read on the server", async () => {
      getAttention.mockResolvedValue(attention(["s3", "s4"]));
      expect(await requestFor({ atg_attention: "changed_on_atg" })).toMatchObject({
        ids: ["s3", "s4"],
      });
    });

    it("lists nothing, without asking for sales, when nothing waits or it cannot be read", async () => {
      getAttention.mockResolvedValue(attention([]));
      const none = await salesListController.fetch(
        salesListController.parseQuery({ atg_attention: "changed_on_atg" }),
      );
      expect(none.rows).toEqual([]);
      getAttention.mockResolvedValue({ status: "unavailable" });
      const failed = await salesListController.fetch(
        salesListController.parseQuery({ atg_attention: "changed_on_atg" }),
      );
      expect(failed.rows).toEqual([]);
      expect(getList).not.toHaveBeenCalled();
    });

    it("ignores a kind it does not know", async () => {
      expect(await requestFor({ atg_attention: "everything" })).not.toHaveProperty("ids");
      expect(getAttention).not.toHaveBeenCalled();
    });
  });
});
