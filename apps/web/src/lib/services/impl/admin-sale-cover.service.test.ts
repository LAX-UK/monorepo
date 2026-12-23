import type { IAuthedApiClient } from "@/lib/services/http/authed-api-client";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AdminSaleCoverService } from "./admin-sale-cover.service";

function serviceAnswering(body: unknown) {
  const json = vi.fn().mockResolvedValue(body);
  return { service: new AdminSaleCoverService({ json } as unknown as IAuthedApiClient), json };
}

describe("featuring one lot", () => {
  it("hands back what is inside the API's data envelope", async () => {
    const { service, json } = serviceAnswering({
      ok: true,
      status: 200,
      data: { data: { featuredLotIds: ["a", "b"], rank: 2 } },
    });
    const result = await service.featureLot("sale 1", "lot_1");
    expect(result).toMatchObject({ ok: true, data: { featuredLotIds: ["a", "b"], rank: 2 } });
    expect(json).toHaveBeenCalledWith("/admin/sales/sale%201/featured-lots/lot_1", {
      method: "PUT",
    });
  });

  it("does the same when removing", async () => {
    const { service } = serviceAnswering({
      ok: true,
      status: 200,
      data: { data: { featuredLotIds: ["a"] } },
    });
    expect(await service.unfeatureLot("s", "l")).toMatchObject({
      ok: true,
      data: { featuredLotIds: ["a"] },
    });
  });

  it("passes a refusal on untouched", async () => {
    const refusal = { ok: false, message: "full", status: 422, code: "featured_lots_invalid" };
    const { service } = serviceAnswering(refusal);
    expect(await service.featureLot("s", "l")).toEqual(refusal);
  });
});
