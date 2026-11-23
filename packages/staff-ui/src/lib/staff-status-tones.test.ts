import { describe, expect, it } from "vitest";
import { STAFF_STATUS_TONES, staffStatusTone } from "./staff-status-tones.js";

describe("staffStatusTone", () => {
  it("gives Refunded one tone wherever it shows: payment, order and refund rows", () => {
    expect(staffStatusTone("payment", "refunded")).toBe("neutral");
    expect(staffStatusTone("payment", "partially_refunded")).toBe("neutral");
    expect(staffStatusTone("refund", "succeeded")).toBe("neutral");
    expect(staffStatusTone("refund", "refunded")).toBe("neutral");
  });

  it("keeps draft neutral in every family that has it", () => {
    expect(staffStatusTone("publishing", "draft")).toBe("neutral");
    for (const tones of Object.values(STAFF_STATUS_TONES)) {
      if ("draft" in tones) expect(tones.draft).toBe("neutral");
    }
  });

  it("keeps a cancelled payment or refund neutral; red is for failures", () => {
    expect(staffStatusTone("payment", "cancelled")).toBe("neutral");
    expect(staffStatusTone("refund", "cancelled")).toBe("neutral");
    expect(staffStatusTone("payment", "failed")).toBe("danger");
    expect(staffStatusTone("payment", "payment_failed")).toBe("danger");
    expect(staffStatusTone("refund", "failed")).toBe("danger");
  });

  it("reads both apps' spellings of the same payment state alike", () => {
    expect(staffStatusTone("payment", "captured")).toBe(staffStatusTone("payment", "paid"));
    expect(staffStatusTone("payment", "authorized")).toBe(staffStatusTone("payment", "authorised"));
    expect(staffStatusTone("payment", "pending")).toBe(
      staffStatusTone("payment", "pending_payment"),
    );
  });

  it("marks done as success and waiting as warning", () => {
    expect(staffStatusTone("payment", "paid")).toBe("success");
    expect(staffStatusTone("publishing", "published")).toBe("success");
    expect(staffStatusTone("payment", "pending")).toBe("warning");
    expect(staffStatusTone("refund", "pending")).toBe("warning");
  });

  it("is neutral for a state it does not know, so a new API value still renders", () => {
    expect(staffStatusTone("payment", "something_new")).toBe("neutral");
    expect(staffStatusTone("publishing", "toString")).toBe("neutral");
  });
});
