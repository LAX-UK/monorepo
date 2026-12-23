import { describe, expect, it } from "vitest";
import {
  accountOnboardingBodySchema,
  accountOnboardingClientFormSchema,
  isAccountOnboardingComplete,
} from "./account-onboarding.js";

describe("accountOnboardingBodySchema", () => {
  it("outputs submit body without acceptTerms or turnstile", () => {
    const parsed = accountOnboardingBodySchema.parse({
      firstName: " Ada ",
      lastName: " Lovelace ",
      persona: "individual",
      acceptTerms: true,
      turnstileToken: "ignored",
    });
    expect(parsed).toEqual({
      firstName: "Ada",
      lastName: "Lovelace",
      persona: "individual",
    });
  });
});

describe("accountOnboardingClientFormSchema", () => {
  it("reports a bad phone number on phone.number alongside the other field errors", () => {
    const result = accountOnboardingClientFormSchema.safeParse({
      firstName: "",
      lastName: "",
      persona: "individual",
      acceptTerms: false,
      phone: { country: "GB", number: "12" },
    });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((issue) => issue.path.join("."));
    expect(paths).toEqual(
      expect.arrayContaining(["firstName", "lastName", "acceptTerms", "phone.number"]),
    );
  });

  it("accepts an empty phone number", () => {
    const result = accountOnboardingClientFormSchema.safeParse({
      firstName: "Ada",
      lastName: "Lovelace",
      persona: "individual",
      acceptTerms: true,
      phone: { country: "GB", number: "" },
    });
    expect(result.success).toBe(true);
  });
});

describe("isAccountOnboardingComplete", () => {
  it("requires terms timestamp (persona optional for legacy users)", () => {
    expect(isAccountOnboardingComplete({ termsAcceptedAt: new Date() })).toBe(true);
    expect(isAccountOnboardingComplete({ termsAcceptedAt: null })).toBe(false);
  });
});
