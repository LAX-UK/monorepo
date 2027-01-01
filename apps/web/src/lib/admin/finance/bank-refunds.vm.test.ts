import { pinClock } from "@/test/pin-clock";
import { describe, expect, it } from "vitest";
import {
  APPROVED,
  FIXTURE_ACCOUNT_NUMBER,
  OWN_REQUEST,
  OWN_SOURCE,
  WAITING,
  WITHDRAWN,
} from "./bank-refunds.fixtures";
import {
  BANK_REFUND_COPY,
  activeBankRefundStatus,
  approveFacts,
  approveFailureMessage,
  bankRefundStatus,
  bankRefundTabs,
  bankRefundTimeline,
  destinationLabel,
  isFinalRefusal,
  ownRequestNotice,
} from "./bank-refunds.vm";

pinClock("2026-12-15T12:00:00Z");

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

  it("has a tab, a status and a timeline title for a withdrawn request and for the source's history", () => {
    expect(bankRefundTabs({}).map((tab) => tab.label)).toContain("Withdrawn");
    expect(bankRefundStatus("withdrawn").label).toBe("Withdrawn");
    const timeline = bankRefundTimeline({
      ...WITHDRAWN,
      audit: [
        {
          id: 1,
          action: "requested",
          actor: null,
          message: null,
          occurredAt: "2026-12-22T10:00:00.000Z",
        },
        {
          id: 2,
          action: "withdrawn",
          actor: null,
          message: null,
          occurredAt: "2026-12-22T11:00:00.000Z",
        },
        {
          id: 3,
          action: "source_recorded",
          actor: null,
          message: null,
          occurredAt: "2026-12-21T09:00:00.000Z",
        },
        {
          id: 4,
          action: "source_superseded",
          actor: null,
          message: null,
          occurredAt: "2026-12-21T10:00:00.000Z",
        },
      ],
    });
    expect(timeline.map((event) => event.title)).toEqual([
      "Refund requested",
      "Request withdrawn",
      "Sending account recorded",
      "Sending account corrected",
    ]);
  });

  it("names who recorded the account on the approve facts, and says why they cannot approve", () => {
    expect(approveFacts(WAITING)).toContainEqual({
      label: "Account recorded by",
      value: "Chloe Martin, Mon 21 Dec, 09:40 GMT",
    });
    expect(OWN_SOURCE.approveRefusal).toMatch(/You recorded the account/);
  });

  it("gives the person who asked the reason they cannot approve", () => {
    expect(ownRequestNotice(OWN_REQUEST)).toMatch(/different member of staff/);
    expect(ownRequestNotice(WAITING)).toBeNull();
    expect(ownRequestNotice(APPROVED)).toBeNull();
  });
});

describe("bankRefundTimeline", () => {
  it("lists the audit trail with a refusal's sentence, marked as a problem", () => {
    const events = bankRefundTimeline({
      ...WAITING,
      audit: [
        {
          id: 1,
          action: "requested",
          actor: { id: "u1", name: "Asha Patel" },
          message: null,
          occurredAt: "2026-12-01T10:00:00.000Z",
        },
        {
          id: 2,
          action: "refused",
          actor: { id: "u1", name: "Asha Patel" },
          message: "A different member of staff must approve it.",
          occurredAt: "2026-12-01T10:05:00.000Z",
        },
      ],
    });
    expect(events.map((e) => e.title)).toEqual(["Refund requested", "Refused"]);
    expect(events[1]).toMatchObject({
      detail: "A different member of staff must approve it.",
      tone: "danger",
    });
  });
});

describe("approve failures", () => {
  it("treats a refusal from the record as final, and a rate limit or lost answer as passing", () => {
    expect(isFinalRefusal(403)).toBe(true);
    expect(isFinalRefusal(409)).toBe(true);
    expect(isFinalRefusal(429)).toBe(false);
    expect(isFinalRefusal(408)).toBe(false);
    expect(isFinalRefusal(500)).toBe(false);
    expect(isFinalRefusal(undefined)).toBe(false);
  });

  it("names the wait on a 429 and keeps the API's own sentence otherwise", () => {
    expect(approveFailureMessage({ error: "x", status: 429 })).toBe(BANK_REFUND_COPY.rateLimited);
    expect(approveFailureMessage({ error: "No.", status: 403 })).toBe("No.");
  });
});
