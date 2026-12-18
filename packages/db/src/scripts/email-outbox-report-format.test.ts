import { describe, expect, it } from "vitest";
import {
  type OutboxReportData,
  buildVerdict,
  formatLondon,
  maskAddresses,
  parseHours,
  renderReport,
  shortError,
} from "./email-outbox-report-format.js";

const base = (over: Partial<OutboxReportData> = {}): OutboxReportData => ({
  hours: 24,
  generatedAt: new Date("2026-12-18T01:00:00Z"),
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
  stuckSending: 0,
  withProviderMessageId: 12,
  suppressionTotals: [],
  windowRowsSuppressed: [],
  ...over,
});
const group = (status: string, count: number) => ({
  template: "t",
  status,
  category: "transactional",
  stream: "transactional",
  count,
});

describe("maskAddresses", () => {
  it("masks plain, quoted and non-ASCII addresses", () => {
    expect(maskAddresses("bounce for jane.doe@example.com now")).toBe(
      "bounce for •••@example.com now",
    );
    expect(maskAddresses('"Jane D"@example.org x')).toBe("•••@example.org x");
    expect(maskAddresses("josé@exämple.de")).toBe("•••@exämple.de");
  });
});

describe("shortError", () => {
  it("masks, flattens and cuts to 120 characters", () => {
    const out = shortError(`a@b.co ${"x".repeat(300)}\n y`);
    expect(out).not.toContain("a@b.co");
    expect(Array.from(out).length).toBeLessThanOrEqual(120);
  });
  it("handles empty", () => {
    expect(shortError(null)).toBe("(none)");
  });
});

describe("parseHours", () => {
  it("defaults and validates", () => {
    expect(parseHours(undefined)).toBe(24);
    expect(parseHours("72")).toBe(72);
    expect(() => parseHours("5")).toThrow();
  });
});

describe("formatLondon", () => {
  it("formats winter and summer London time", () => {
    expect(formatLondon(new Date("2026-12-18T00:58:00Z"))).toBe("Fri 18 Dec, 00:58 GMT");
    expect(formatLondon(new Date("2026-07-01T12:00:00Z"))).toBe("Wed 1 Jul, 13:00 BST");
  });
});

describe("buildVerdict", () => {
  it("all sent", () => {
    expect(buildVerdict(base())).toBe("All 12 emails were handed to Postmark.");
  });
  it("none queued", () => {
    expect(buildVerdict(base({ groups: [] }))).toBe("No emails were queued in the last 24 hours.");
  });
  it("suppressed", () => {
    const v = buildVerdict(
      base({
        groups: [group("suppressed", 2), group("sent", 1)],
        windowRowsSuppressed: [{ reason: "hard_bounce", count: 2 }],
      }),
    );
    expect(v).toBe(
      "⚠️ 2 of 3 were marked suppressed before sending: the recipient is on the do-not-email list (reason: hard_bounce).",
    );
  });
  it("stuck", () => {
    expect(buildVerdict(base({ groups: [group("sending", 1)], stuckSending: 1 }))).toBe(
      "⚠️ 1 email is stuck in sending.",
    );
  });
  it("failed, pending and missing message id", () => {
    expect(buildVerdict(base({ groups: [group("failed", 1), group("sent", 1)] }))).toContain(
      "1 of 2 failed",
    );
    expect(buildVerdict(base({ groups: [group("pending", 2)] }))).toContain(
      "2 of 2 are still waiting",
    );
    expect(buildVerdict(base({ withProviderMessageId: 0 }))).toContain(
      "none has a Postmark message id",
    );
  });
});

describe("renderReport", () => {
  it("starts with the verdict and never renders addresses", () => {
    const md = renderReport(
      base({
        groups: [group("failed", 1)],
        unsent: [
          {
            template: "t",
            status: "failed",
            attempts: 3,
            ageMinutes: 90,
            lastError: "rejected jane@example.com | `x`",
          },
        ],
      }),
    );
    expect(md.split("\n").slice(0, 3).join("\n")).toContain("failed to send");
    expect(md).not.toContain("jane@example.com");
    expect(md).toContain("•••@example.com");
    expect(md).not.toMatch(/to_snapshot/u);
    expect(md).toContain("Fri 18 Dec, 01:00 GMT");
  });
});
