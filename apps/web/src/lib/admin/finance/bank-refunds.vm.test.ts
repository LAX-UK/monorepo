import { describe, expect, it } from "vitest";
import { APPROVED, FIXTURE_ACCOUNT_NUMBER, OWN_REQUEST, WAITING } from "./bank-refunds.fixtures";
import {
  activeBankRefundStatus,
  approveFacts,
  bankRefundTabs,
  destinationLabel,
  ownRequestNotice,
} from "./bank-refunds.vm";

describe("bank refunds view model", () => {
  it("shows an account as sort code and last four only", () => {
    expect(destinationLabel({ sortCode: "123456", accountLast4: "5678" })).toBe(
      "12-34-56 · ending 5678",
    );
    const facts = JSON.stringify(approveFacts(WAITING));
    expect(facts).not.toContain(FIXTURE_ACCOUNT_NUMBER);
    expect(facts).toContain("ending 5678");
  });

  it("lands on the refunds waiting for approval, and ignores an unknown status", () => {
    expect(activeBankRefundStatus({})).toBe("requested");
    expect(activeBankRefundStatus({ status: "approved" })).toBe("approved");
    expect(activeBankRefundStatus({ status: "nonsense" })).toBe("requested");
  });

  it("keeps the default tab's link clean", () => {
    const [first, second] = bankRefundTabs({});
    expect(first?.href).toBe("/admin/finance/bank-refunds");
    expect(second?.href).toContain("status=approved");
  });

  it("gives the person who asked the reason they cannot approve", () => {
    expect(ownRequestNotice(OWN_REQUEST)).toMatch(/different member of staff/);
    expect(ownRequestNotice(WAITING)).toBeNull();
    expect(ownRequestNotice(APPROVED)).toBeNull();
  });
});
