import { emailHash } from "@auction/email";
import { describe, expect, it, vi } from "vitest";
import { POSTMARK_BOUNCE_TYPES, mapPostmarkRecordType } from "./postmark-webhook-event-registry.js";
import { PostmarkWebhookService } from "./postmark-webhook.service.js";

const EXPECTED: Record<string, "bounce" | "complaint" | "soft_bounce" | null> = {
  HardBounce: "bounce",
  Transient: "soft_bounce",
  Unsubscribe: null,
  Subscribe: null,
  AutoResponder: null,
  AddressChange: null,
  DnsError: "soft_bounce",
  SpamNotification: null,
  OpenRelayTest: null,
  Unknown: "soft_bounce",
  SoftBounce: "soft_bounce",
  VirusNotification: null,
  ChallengeVerification: null,
  BadEmailAddress: "bounce",
  SpamComplaint: "complaint",
  ManuallyDeactivated: "bounce",
  Unconfirmed: null,
  Blocked: "soft_bounce",
  SMTPApiError: null,
  InboundError: null,
  DMARCPolicy: null,
  TemplateRenderingFailed: null,
};

describe("mapPostmarkRecordType for Bounce", () => {
  it("covers every Postmark type in the table", () => {
    expect(Object.keys(POSTMARK_BOUNCE_TYPES).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  for (const [type, expected] of Object.entries(EXPECTED)) {
    it(`${type} -> ${expected ?? "ignored"}`, () => {
      expect(mapPostmarkRecordType("Bounce", { Type: type })).toBe(expected);
    });
  }

  it("Inactive=true makes every non-complaint type a hard bounce", () => {
    for (const type of Object.keys(EXPECTED)) {
      const expected = type === "SpamComplaint" ? "complaint" : "bounce";
      expect(mapPostmarkRecordType("Bounce", { Type: type, Inactive: true })).toBe(expected);
    }
  });

  it("Inactive=false changes nothing", () => {
    expect(
      mapPostmarkRecordType("Bounce", {
        Type: "AutoResponder",
        Inactive: false,
      }),
    ).toBeNull();
  });

  it("falls back to soft_bounce for an unknown or missing Type", () => {
    expect(mapPostmarkRecordType("Bounce", { Type: "BrandNewType" })).toBe("soft_bounce");
    expect(mapPostmarkRecordType("Bounce", {})).toBe("soft_bounce");
    expect(mapPostmarkRecordType("Bounce", { Type: "toString" })).toBe("soft_bounce");
  });
});

function setup(softCount = 0) {
  const ingest = {
    insertEmailEvent: vi.fn(),
    findOutboxByMessageId: vi.fn().mockResolvedValue(null),
    countSoftBouncesForEmailSince: vi.fn().mockResolvedValue(softCount),
    updateUserEmailStatusByEmail: vi.fn(),
    updateUserEmailStatusByUserId: vi.fn(),
  };
  const suppressions = { upsert: vi.fn(), liftMarketingOptOut: vi.fn() };
  const service = new PostmarkWebhookService(ingest, suppressions, vi.fn());
  return { ingest, suppressions, service };
}

describe("PostmarkWebhookService bounce handling", () => {
  it("AutoResponder stores no event and creates no suppression", async () => {
    const { ingest, suppressions, service } = setup();
    await service.handle({
      RecordType: "Bounce",
      Type: "AutoResponder",
      Email: "a@example.com",
    });
    expect(ingest.insertEmailEvent).not.toHaveBeenCalled();
    expect(ingest.countSoftBouncesForEmailSince).not.toHaveBeenCalled();
    expect(suppressions.upsert).not.toHaveBeenCalled();
    expect(ingest.updateUserEmailStatusByEmail).not.toHaveBeenCalled();
  });

  it("HardBounce suppresses as hard_bounce", async () => {
    const { suppressions, service } = setup();
    await service.handle({
      RecordType: "Bounce",
      Type: "HardBounce",
      Email: "a@example.com",
    });
    expect(suppressions.upsert).toHaveBeenCalledWith(emailHash("a@example.com"), "hard_bounce");
  });

  it("an Inactive SoftBounce suppresses as hard_bounce", async () => {
    const { suppressions, service } = setup();
    await service.handle({
      RecordType: "Bounce",
      Type: "SoftBounce",
      Inactive: true,
      Email: "a@example.com",
    });
    expect(suppressions.upsert).toHaveBeenCalledWith(emailHash("a@example.com"), "hard_bounce");
  });

  it("a soft bounce below the threshold is stored without suppressing", async () => {
    const { ingest, suppressions, service } = setup(2);
    await service.handle({
      RecordType: "Bounce",
      Type: "Transient",
      Email: "a@example.com",
    });
    expect(ingest.insertEmailEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: "soft_bounce" }),
    );
    expect(suppressions.upsert).not.toHaveBeenCalled();
  });

  it("the third soft bounce in 30 days suppresses", async () => {
    const { ingest, suppressions, service } = setup(3);
    await service.handle({
      RecordType: "Bounce",
      Type: "Transient",
      Email: "A@Example.com",
    });
    const [email, since] = ingest.countSoftBouncesForEmailSince.mock.calls[0] as [string, Date];
    expect(email).toBe("a@example.com");
    expect(Date.now() - since.getTime()).toBeGreaterThan(29.9 * 86_400_000);
    expect(Date.now() - since.getTime()).toBeLessThan(30.1 * 86_400_000);
    expect(suppressions.upsert).toHaveBeenCalledWith(
      emailHash("a@example.com"),
      "soft_bounce_threshold",
    );
  });
});
