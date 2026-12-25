import { describe, expect, it, vi } from "vitest";
import type { ShopUnitOfWork } from "../ports/shop-unit-of-work.js";
import { createAccountingAuditTrail } from "./lax-admin-accounting.js";

function setup() {
  const append = vi.fn(async (_entry: Record<string, unknown>) => {});
  const run = vi.fn(async (work: (tx: { audit: { append: typeof append } }) => unknown) =>
    work({ audit: { append } }),
  );
  const trail = createAccountingAuditTrail({ run } as unknown as Pick<ShopUnitOfWork, "run">);
  return { trail, append, run };
}

const input = {
  documentId: "7d1b7a3e-3b4f-4a52-9d3a-0d6f4e0d5c11",
  actorUserId: "staff-1",
  payload: { reference: "LAX-SHOP-INV-01hx3", outcome: "queued" },
};

describe("createAccountingAuditTrail", () => {
  it("records a Try again as one audit entry on the document, by the person who asked", async () => {
    const { trail, append, run } = setup();
    await trail.retryRequested(input);
    expect(run).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith({
      actorSubjectId: "staff-1",
      capability: "accounting.write",
      action: "accounting_document.retry_requested",
      targetType: "accounting_document",
      targetId: input.documentId,
      afterJson: input.payload,
    });
  });

  it("records a Release under its own action", async () => {
    const { trail, append } = setup();
    await trail.releaseRequested(input);
    expect(append).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "accounting_document.release_requested",
        capability: "accounting.write",
        targetId: input.documentId,
        afterJson: input.payload,
      }),
    );
  });

  it("lets a failed write reach the caller instead of swallowing it", async () => {
    const append = vi.fn(async () => {
      throw new Error("audit store down");
    });
    const run = vi.fn(async (work: (tx: { audit: { append: typeof append } }) => unknown) =>
      work({ audit: { append } }),
    );
    const trail = createAccountingAuditTrail({ run } as unknown as Pick<ShopUnitOfWork, "run">);
    await expect(trail.retryRequested(input)).rejects.toThrow("audit store down");
  });
});
