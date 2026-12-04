import { beforeEach, describe, expect, it, vi } from "vitest";

const bulk = vi.hoisted(() => vi.fn());
vi.mock("@/lib/actions/admin", () => ({
  adminBulkLotsResultAction: (...args: unknown[]) => bulk(...args),
}));

const { getLotBulkOperations } = await import("./lots");

const operation = (id: string) => {
  const op = getLotBulkOperations(true).find((x) => x.id === id);
  if (!op) throw new Error(`no ${id} operation`);
  return op;
};

describe("bulk lot operations", () => {
  beforeEach(() => bulk.mockReset());

  it("asks for a reason before withdrawing lots and sends it", async () => {
    const withdraw = operation("cancel");
    expect(withdraw.reasonPrompt?.fieldLabel).toBe("Reason for withdrawing");
    expect(withdraw.confirm).toBeUndefined();
    await withdraw.run(["l1", "l2"], { reason: "Seller asked to pull the work" });
    expect(bulk).toHaveBeenCalledWith({
      ids: ["l1", "l2"],
      op: "cancel",
      reason: "Seller asked to pull the work",
    });
  });

  it("leaves withdrawing and deleting to staff who can manage the auction", () => {
    const ids = getLotBulkOperations(false).map((x) => x.id);
    expect(ids).toEqual(["publish"]);
  });

  it("publishes without a prompt", async () => {
    await operation("publish").run(["l1"]);
    expect(bulk).toHaveBeenCalledWith({ ids: ["l1"], op: "publish" });
  });
});
