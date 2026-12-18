import { describe, expect, it } from "vitest";
import {
  type ReportData,
  buildVerdict,
  formatAge,
  formatLondon,
  maskAddresses,
  parseHours,
  renderReport,
  shortError,
} from "./email-outbox-report-format.js";

const base = (over: Partial<ReportData> = {}): ReportData => ({
  hours: 24,
  generatedAt: new Date("2026-12-18T00:58:00Z"),
  groups: [
    {
      template: "bid-enquiry-received",
      status: "sent",
      category: "transactional",
      stream: "transactional",
      count: 12,
    },
  ],
  unsent: [],
  stuckSending: { count: 0, oldestMinutes: 0 },
  rowsWithProviderId: 12,
  suppressionByReason: [],
  windowOnSuppressionList: [],
  ...over,
});

const group = (status: string, count: number) => ({
  template: "bid-enquiry-received",
  status,
  category: "transactional",
  stream: "transactional",
  count,
});

describe("maskAddresses", () => {
  it("masks plain, quoted and embedded addresses", () => {
    expect(maskAddresses("550 jane.doe+x@example.co.uk rejected")).toBe(
      "550 •••@example.co.uk rejected",
    );
    expect(maskAddresses('"Jane Doe"@example.com bad')).toBe("•••@example.com bad");
    expect(maskAddresses("a@b.com and c@d.org")).toBe("•••@b.com and •••@d.org");
  });
});

describe("shortError", () => {
  it("masks first, collapses whitespace and cuts to 120 characters", () => {
    const out = shortError(`Invalid ${"x".repeat(300)}@example.com\nbody`);
    expect(out).not.toContain("xxxx@");
    expect(Array.from(shortError("e".repeat(500))).length).toBe(120);
    expect(shortError(null)).toBe("");
  });
});

describe("formatting", () => {
  it("formats London time", () => {
    expect(formatLondon(new Date("2026-12-18T00:58:00Z"))).toBe("Fri 18 Dec, 00:58 GMT");
    expect(formatLondon(new Date("2026-07-01T11:05:00Z"))).toBe("Wed 1 Jul, 12:05 BST");
  });
  it("formats ages", () => {
    expect(formatAge(3)).toBe("3 min");
    expect(formatAge(125)).toBe("2 h 5 min");
  });
  it("accepts only allowed hours", () => {
    expect(parseHours(undefined)).toBe(24);
    expect(parseHours("72")).toBe(72);
    expect(() => parseHours("5")).toThrow();
  });
});

describe("buildVerdict", () => {
  it("all sent", () => {
    expect(buildVerdict(base())).toBe("All 12 emails were handed to Postmark.");
  });
  it("nothing queued", () => {
    expect(buildVerdict(base({ groups: [] }))).toBe("No emails were queued in the last 24 hours.");
  });
  it("suppressed with reason", () => {
    const v = buildVerdict(
      base({
        groups: [group("suppressed", 2), group("sent", 1)],
        windowOnSuppressionList: [{ reason: "hard_bounce", count: 2 }],
      }),
    );
    expect(v).toBe(
      "⚠️ 2 of 3 were marked suppressed before sending: the recipient is on the do-not-email list (reason: hard_bounce).",
    );
  });
  it("stuck in sending", () => {
    const v = buildVerdict(
      base({ groups: [group("sending", 1)], stuckSending: { count: 1, oldestMinutes: 30 } }),
    );
    expect(v).toBe("⚠️ 1 email is stuck in sending (the oldest for 30 min).");
  });
  it("failed, pending and missing provider id", () => {
    expect(buildVerdict(base({ groups: [group("failed", 1), group("sent", 2)] }))).toContain(
      "1 of 3",
    );
    expect(buildVerdict(base({ groups: [group("pending", 2)] }))).toContain("still waiting");
    expect(buildVerdict(base({ rowsWithProviderId: 0 }))).toContain(
      "none has a Postmark message id",
    );
  });
});

describe("renderReport", () => {
  it("starts with the verdict, masks errors and renders no address", () => {
    const md = renderReport(
      base({
        groups: [group("failed", 1)],
        unsent: [
          {
            template: "bid-enquiry-received",
            status: "failed",
            attempts: 3,
            ageMinutes: 90,
            createdAt: new Date("2026-12-18T00:00:00Z"),
            lastError: "ErrorCode 406: jane@example.com is inactive | <b>x</b>",
          },
        ],
      }),
    );
    expect(md.split("\n")[2]).toMatch(/^\*\*⚠️ 1 of 1/);
    expect(md).toContain("•••@example.com");
    expect(md).not.toContain("jane@");
    expect(md).not.toMatch(/subject|to_snapshot/i);
    expect(md).toContain("What this means");
  });
});
