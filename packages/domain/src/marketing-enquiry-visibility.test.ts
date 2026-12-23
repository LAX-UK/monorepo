import { describe, expect, it } from "vitest";
import { canReplyToEnquiry } from "./marketing-enquiry-visibility.js";

describe("canReplyToEnquiry", () => {
  // A specialist: holds the reply capability, reads private sale enquiries, not general ones.
  const specialist = {
    userId: "sp",
    readsGeneral: false,
    readsPrivateSale: true,
    canReply: true,
  };
  const readOnly = {
    userId: "ro",
    readsGeneral: true,
    readsPrivateSale: true,
    canReply: false,
  };
  const clientServices = {
    userId: "cs",
    readsGeneral: true,
    readsPrivateSale: true,
    canReply: true,
  };

  it("lets a specialist reply to a lot enquiry assigned to them", () => {
    expect(canReplyToEnquiry({ intent: "lot", assignedToUserId: "sp" }, specialist)).toBe(true);
    expect(canReplyToEnquiry({ intent: "general", assignedToUserId: "sp" }, specialist)).toBe(true);
  });

  it("does not let the same specialist reply when it is not assigned to them", () => {
    expect(canReplyToEnquiry({ intent: "lot", assignedToUserId: null }, specialist)).toBe(false);
    expect(canReplyToEnquiry({ intent: "lot", assignedToUserId: "other" }, specialist)).toBe(false);
  });

  it("does not let read-only staff reply to anything they can read", () => {
    expect(canReplyToEnquiry({ intent: "general", assignedToUserId: "ro" }, readOnly)).toBe(false);
    expect(
      canReplyToEnquiry({ intent: "private_sale_sell", assignedToUserId: null }, readOnly),
    ).toBe(false);
  });

  it("keeps the private sale rules: only those who read private sale enquiries, even if assigned", () => {
    const sale = { intent: "private_sale_buy", assignedToUserId: "sp" };
    expect(canReplyToEnquiry(sale, specialist)).toBe(true);
    expect(canReplyToEnquiry(sale, { ...specialist, readsPrivateSale: false })).toBe(false);
    expect(canReplyToEnquiry(sale, clientServices)).toBe(true);
  });
});
