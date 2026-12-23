import { describe, expect, it } from "vitest";
import { EMAIL_TEMPLATE_LABELS, describeEmailTemplate } from "./template-labels.js";
import { templateNames } from "./types.js";

describe("email template labels", () => {
  it("labels every template in plain words, never its id", () => {
    for (const name of templateNames) {
      const label = EMAIL_TEMPLATE_LABELS[name];
      expect(label.length).toBeGreaterThan(0);
      expect(label).not.toMatch(/^[a-z0-9]+(-[a-z0-9]+)+$/);
    }
  });

  it("names two-step verification as Account and hosted sign-in do (CSW-109)", () => {
    expect(EMAIL_TEMPLATE_LABELS["2fa-enabled"]).toBe("Two-step verification turned on");
    expect(EMAIL_TEMPLATE_LABELS["2fa-disabled"]).toBe("Two-step verification turned off");
    expect(EMAIL_TEMPLATE_LABELS["2fa-reset-by-support"]).toBe(
      "Two-step verification reset by support",
    );
    expect(EMAIL_TEMPLATE_LABELS["two-step-reminder-notice"]).toBe(
      "Two-step verification reminder",
    );
    for (const label of Object.values(EMAIL_TEMPLATE_LABELS)) {
      expect(label).not.toMatch(/two-step sign-in|two-factor|2fa/i);
    }
  });

  it("marks optional mail from the suppression policy", () => {
    expect(describeEmailTemplate("lot-ended-seller")).toMatchObject({ essential: false });
    expect(describeEmailTemplate("bid-outbid")).toEqual({ label: "Outbid", essential: true });
    expect(describeEmailTemplate("payment-invoice")).toEqual({
      label: "Invoice",
      essential: true,
    });
  });

  it("reads a retired template generically and treats it as essential", () => {
    expect(describeEmailTemplate("retired-thing")).toEqual({ label: "Email", essential: true });
  });
});
