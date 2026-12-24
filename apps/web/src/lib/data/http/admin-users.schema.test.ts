import { describe, expect, it } from "vitest";
import { adminLaxAuctionsRecordingSchema, adminUserDetailRowSchema } from "./admin-users.schema";

describe("adminUserDetailRowSchema", () => {
  it.each([true, false])("preserves detail securityStatusAvailable=%s", (available) => {
    const detail = adminUserDetailRowSchema.parse({
      id: "u1",
      email: "client@example.com",
      name: "Client",
      securityStatusAvailable: available,
      twoFactorEnabled: false,
    });

    expect(detail.securityStatusAvailable).toBe(available);
    expect(detail.twoFactorEnabled).toBe(false);
  });

  it("treats missing availability as unavailable", () => {
    const detail = adminUserDetailRowSchema.parse({
      id: "u1",
      email: "client@example.com",
      name: "Client",
      twoFactorEnabled: false,
    });

    expect(detail.securityStatusAvailable).toBe(false);
  });

  it("keeps sign-in method kinds and reads a missing or malformed answer as not available", () => {
    const base = { id: "u1", email: "client@example.com", name: "Client" };
    const kinds = { password: true, google: false, apple: true, passkeys: 1 };

    expect(
      adminUserDetailRowSchema.parse({ ...base, signInMethodKinds: kinds }).signInMethodKinds,
    ).toEqual(kinds);
    expect(adminUserDetailRowSchema.parse(base).signInMethodKinds).toBeNull();
    expect(
      adminUserDetailRowSchema.parse({ ...base, signInMethodKinds: { password: "yes" } })
        .signInMethodKinds,
    ).toBeNull();
  });
});

describe("adminUserDetailRowSchema LAX Auctions facts", () => {
  const base = { id: "u1", email: "client@example.com", name: "Client" };

  it("keeps the three LAX Auctions times as sent", () => {
    const detail = adminUserDetailRowSchema.parse({
      ...base,
      laxAuctionsJoinedAt: "2026-01-14T04:49:00.000Z",
      laxAuctionsFirstSignedInAt: "2026-01-14T04:53:00.000Z",
      laxAuctionsLastSignedInAt: "2026-02-24T19:12:00.000Z",
    });
    expect(detail.laxAuctionsJoinedAt).toBe("2026-01-14T04:49:00.000Z");
    expect(detail.laxAuctionsFirstSignedInAt).toBe("2026-01-14T04:53:00.000Z");
    expect(detail.laxAuctionsLastSignedInAt).toBe("2026-02-24T19:12:00.000Z");
  });

  it("reads missing times as not recorded", () => {
    const detail = adminUserDetailRowSchema.parse(base);
    expect(detail.laxAuctionsJoinedAt).toBeNull();
    expect(detail.laxAuctionsFirstSignedInAt).toBeNull();
    expect(detail.laxAuctionsLastSignedInAt).toBeNull();
  });
});

describe("adminLaxAuctionsRecordingSchema", () => {
  it("reads the start date once recording has started", () => {
    expect(
      adminLaxAuctionsRecordingSchema.parse({
        recordingStarted: true,
        recordedFrom: "2026-01-11T00:00:00.000Z",
        weekStart: "2026-02-22",
      }),
    ).toEqual({ started: true, recordedFrom: "2026-01-11T00:00:00.000Z" });
  });

  it("reads not started, a missing flag and an unusable date as not started", () => {
    expect(adminLaxAuctionsRecordingSchema.parse({ recordingStarted: false })).toEqual({
      started: false,
    });
    expect(adminLaxAuctionsRecordingSchema.parse({})).toEqual({ started: false });
    expect(
      adminLaxAuctionsRecordingSchema.parse({ recordingStarted: true, recordedFrom: "soon" }),
    ).toEqual({ started: false });
  });
});
