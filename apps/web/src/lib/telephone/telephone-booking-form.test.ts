import { describe, expect, it } from "vitest";
import {
  TELEPHONE_BOOKING_ERRORS,
  telephoneBookingFormSchema,
  telephoneBookingRequestFields,
} from "./telephone-booking-form";

const buyer = "6f1b3a0e-1b1e-4c52-9c47-2b5d0a9f1a11";

describe("telephoneBookingFormSchema", () => {
  it("rejects an authorised maximum that is not an amount", () => {
    const result = telephoneBookingFormSchema.safeParse({
      buyerLegalEntityId: buyer,
      authorizedMaxPence: Number.NaN,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(TELEPHONE_BOOKING_ERRORS.authorisedMaxInvalid);
  });

  it("rejects £0", () => {
    const result = telephoneBookingFormSchema.safeParse({
      buyerLegalEntityId: buyer,
      authorizedMaxPence: 0,
    });
    expect(result.error?.issues[0]?.message).toBe(
      TELEPHONE_BOOKING_ERRORS.authorisedMaxNotPositive,
    );
  });
});

describe("telephoneBookingRequestFields", () => {
  it("sends £5,000 as 5000 pounds, never 5 (CSW-12)", () => {
    expect(
      telephoneBookingRequestFields({
        buyerLegalEntityId: buyer,
        authorizedMaxPence: 500_000,
        buyerNotes: "  Call after 6pm ",
      }),
    ).toEqual({ authorizedMax: 5000, buyerNotes: "Call after 6pm" });
  });

  it("leaves out an empty cap and empty notes", () => {
    expect(
      telephoneBookingRequestFields({
        buyerLegalEntityId: buyer,
        authorizedMaxPence: null,
        buyerNotes: "  ",
      }),
    ).toEqual({});
  });
});
