import {
  ACCOUNT_ONBOARDING_FIELD_IDS,
  accountOnboardingFieldErrors,
  accountOnboardingSummaryItems,
} from "@/lib/auth/account-onboarding-errors";
import { describe, expect, it } from "vitest";

describe("accountOnboardingFieldErrors", () => {
  it("reads the phone's message from phone.number, where the phone check reports it", () => {
    expect(
      accountOnboardingFieldErrors({
        phone: { number: { type: "custom", message: "Enter a valid phone number" } },
      } as never),
    ).toEqual({ phone: "Enter a valid phone number" });
  });

  it("keeps one sentence per field and ignores empty messages", () => {
    expect(
      accountOnboardingFieldErrors({
        firstName: { type: "too_small", message: "First name is required" },
        lastName: { type: "too_small", message: "" },
        acceptTerms: { type: "custom", message: "You must accept the Conditions of Business" },
      } as never),
    ).toEqual({
      firstName: "First name is required",
      acceptTerms: "You must accept the Conditions of Business",
    });
  });
});

describe("accountOnboardingSummaryItems", () => {
  it("lists errors in page order, each linking to its control", () => {
    expect(
      accountOnboardingSummaryItems({
        acceptTerms: "Accept the terms",
        firstName: "Enter your first name",
        phone: "Enter a valid phone number",
      }),
    ).toEqual([
      { fieldId: ACCOUNT_ONBOARDING_FIELD_IDS.firstName, message: "Enter your first name" },
      { fieldId: ACCOUNT_ONBOARDING_FIELD_IDS.phone, message: "Enter a valid phone number" },
      { fieldId: ACCOUNT_ONBOARDING_FIELD_IDS.acceptTerms, message: "Accept the terms" },
    ]);
  });
});
