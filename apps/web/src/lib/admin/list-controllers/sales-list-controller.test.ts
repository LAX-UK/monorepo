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
    expect(await requestFor({ lens: "live" })).toMatchObject({ staffState: "live" });
    expect(await requestFor({ lens: "upcoming" })).toMatchObject({ staffState: "upcoming" });
    expect(await requestFor({ lens: "drafts" })).toMatchObject({ staffState: "draft" });
    expect(await requestFor({ lens: "ended" })).toMatchObject({ staffState: "ended" });
    expect(await requestFor({ lens: "cancelled" })).toMatchObject({ staffState: "cancelled" });
    expect(await requestFor({})).not.toHaveProperty("staffState");
  });

  it("filters by the departments a link names and drops anything that is not an id", async () => {
    expect(
      await requestFor({
        department: "11111111-1111-4111-8111-111111111111,22222222-2222-4222-8222-222222222222",
      }),
    ).toMatchObject({
      departmentIds: [
        "11111111-1111-4111-8111-111111111111",
        "22222222-2222-4222-8222-222222222222",
      ],
    });
    expect(await requestFor({ department: "watches,';drop table sale" })).not.toHaveProperty(
      "departmentIds",
    );
    expect(await requestFor({})).not.toHaveProperty("departmentIds");
  });

  it("never asks for the stored status, which says Draft for a sale ATG runs", async () => {
    expect(await requestFor({ lens: "live" })).not.toHaveProperty("status");
  });

  it("narrows the ended sales by settlement", async () => {
    for (const settlement of ["to_settle", "settled", "by_hand"]) {
      expect(await requestFor({ lens: "ended", settlement })).toMatchObject({
        staffState: "ended",
        settlementStatus: settlement,
      });
    }
  });

  it("keeps links saved before the tabs changed working", async () => {
    expect(await requestFor({ lifecycle: "closed" })).toMatchObject({
      staffState: "ended",
      settlementStatus: "to_settle",
    });
    expect(await requestFor({ lens: "settled", lifecycle: "settled" })).toMatchObject({
      staffState: "ended",
      settlementStatus: "settled",
    });
    expect(await requestFor({ lens: "setup", status: "draft" })).toMatchObject({
      staffState: "draft",
      needsSetup: true,
    });
    expect(await requestFor({ status: "draft" })).toMatchObject({ staffState: "draft" });
    expect(await requestFor({ status: "active" })).toMatchObject({ staffState: "live" });
    expect(await requestFor({ lifecycle: "upcoming" })).toMatchObject({ staffState: "upcoming" });
  });

  it("keeps the Drafts setup filter to drafts", async () => {
    expect(await requestFor({ lens: "drafts", needsSetup: "1" })).toMatchObject({
      staffState: "draft",
      needsSetup: true,
    });
    expect(await requestFor({ lens: "live", needsSetup: "1" })).not.toHaveProperty("needsSetup");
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
