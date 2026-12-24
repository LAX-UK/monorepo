import { describe, expect, it, vi } from "vitest";
import { BidError } from "../../lib/errors.js";
import { BiddingAutoBidHttpApplicationService } from "./bidding-auto-bid-http-application.service.js";

const ENTITY = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const input = {
  lotId: "lot-1",
  placedByUserId: "user-1",
  actingLegalEntityId: ENTITY,
  maxAutoBidAmount: 56_000,
  autoBidStepAmount: 100,
};

function service(setAutoBid: ReturnType<typeof vi.fn>) {
  return new BiddingAutoBidHttpApplicationService({ setAutoBid } as never, null);
}

describe("BiddingAutoBidHttpApplicationService.setAutoBid", () => {
  it("passes the confirmation token to the auto-bid service", async () => {
    const setAutoBid = vi.fn().mockResolvedValue({
      isErr: () => false,
      value: { maxAutoBidAmount: "56000.00", autoBidStepAmount: "100.00", isActive: true },
    });
    await service(setAutoBid).setAutoBid({ ...input, largeBidConfirmation: "tok" });
    expect(setAutoBid).toHaveBeenCalledWith(
      expect.objectContaining({ largeBidConfirmation: "tok" }),
    );
  });

  it("answers a large maximum in its typed form, with the token the bidder sends back", async () => {
    const details = { confirmationToken: "tok", amount: "56000.00", factor: "10" };
    const setAutoBid = vi.fn().mockResolvedValue({
      isErr: () => true,
      error: new BidError("Confirm it.", 409, "large_bid_confirmation_required", details),
    });
    const out = await service(setAutoBid).setAutoBid(input);
    expect(out).toMatchObject({
      kind: "err",
      error: { status: 409, code: "large_bid_confirm", details },
    });
  });

  it("answers an amount above the ceiling in its typed form", async () => {
    const setAutoBid = vi.fn().mockResolvedValue({
      isErr: () => true,
      error: new BidError("Above.", 400, "bid_above_ceiling", { ceiling: "100000000.00" }),
    });
    const out = await service(setAutoBid).setAutoBid(input);
    expect(out).toMatchObject({
      kind: "err",
      error: { status: 400, code: "above_ceiling", details: { ceiling: "100000000.00" } },
    });
  });

  it("leaves every other refusal as it was raised", async () => {
    const setAutoBid = vi.fn().mockResolvedValue({
      isErr: () => true,
      error: new BidError("Past the limit", 403, "organisation_limit_exceeded", { limit: "1.00" }),
    });
    const out = await service(setAutoBid).setAutoBid(input);
    expect(out).toMatchObject({ kind: "err", error: { code: "organisation_limit_exceeded" } });
  });
});
