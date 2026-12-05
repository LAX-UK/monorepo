import { beforeEach, describe, expect, it, vi } from "vitest";

const { getList } = vi.hoisted(() => ({ getList: vi.fn() }));
vi.mock("@/lib/data/http/admin.server", () => ({ getAdminSalesList: getList }));

const { salesListController } = await import("./sales-list-controller");

async function requestFor(search: Record<string, string>) {
  await salesListController.fetch(salesListController.parseQuery(search));
  return getList.mock.calls.at(-1)?.[0];
}

describe("salesListController", () => {
  beforeEach(() => {
    getList.mockReset();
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
});
