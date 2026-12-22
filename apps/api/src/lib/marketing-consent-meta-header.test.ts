import { describe, expect, it } from "vitest";
import {
  CONSENT_TS_MAX_FUTURE_SKEW_MS,
  parseConsentMetaHeader,
  parseMetaClickIdsHeader,
} from "./marketing-consent-meta-header.js";

const NOW = new Date("2026-12-01T10:00:00.000Z");
const meta = (over: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, ts: "2026-12-01T10:00:00.000Z", offered: true, ...over });
const FBP = "fb.1.1700000000000.123456789";
const FBC = "fb.1.1700000000000.AbC-_d";

describe("parseConsentMetaHeader", () => {
  it("parses the consent details", () => {
    expect(parseConsentMetaHeader(meta(), NOW)).toEqual({
      version: 1,
      chosenAt: new Date("2026-12-01T10:00:00.000Z"),
      marketingOffered: true,
    });
  });

  it("returns undefined when the header is absent", () => {
    expect(parseConsentMetaHeader(undefined, NOW)).toBeUndefined();
    expect(parseConsentMetaHeader("", NOW)).toBeUndefined();
  });

  it.each([
    ["not json", "nope"],
    ["an array", "[1]"],
    ["a string", '"x"'],
    ["a missing field", JSON.stringify({ v: 1, ts: "2026-12-01T10:00:00Z" })],
    ["a wrong type", JSON.stringify({ v: "1", ts: "2026-12-01T10:00:00Z", offered: true })],
    ["version zero", meta({ v: 0 })],
    ["a fractional version", meta({ v: 1.5 })],
    ["a non-ISO timestamp", meta({ ts: "yesterday" })],
    ["an impossible date", meta({ ts: "2026-13-45T10:00:00Z" })],
    ["an extra key", meta({ x: 1 })],
    ["an oversized value", meta({ pad: "a".repeat(600) })],
  ])("drops consent details with %s", (_label, value) => {
    expect(parseConsentMetaHeader(value, NOW)).toBeUndefined();
  });

  it("keeps a timestamp exactly at the allowed skew ahead of now", () => {
    const ts = new Date(NOW.getTime() + CONSENT_TS_MAX_FUTURE_SKEW_MS).toISOString();
    expect(parseConsentMetaHeader(meta({ ts }), NOW)?.chosenAt).toEqual(new Date(ts));
  });

  it("drops chosenAt, and keeps the rest, when the timestamp is more than 5 minutes ahead", () => {
    const ts = new Date(NOW.getTime() + CONSENT_TS_MAX_FUTURE_SKEW_MS + 1000).toISOString();
    const parsed = parseConsentMetaHeader(meta({ ts }), NOW);
    expect(parsed).toEqual({ version: 1, marketingOffered: true });
    expect(parsed).not.toHaveProperty("chosenAt");
  });

  it("keeps a timestamp in the past", () => {
    const parsed = parseConsentMetaHeader(meta({ ts: "2020-01-01T00:00:00Z" }), NOW);
    expect(parsed?.chosenAt).toEqual(new Date("2020-01-01T00:00:00Z"));
  });
});

describe("parseMetaClickIdsHeader", () => {
  it("parses both ids", () => {
    expect(parseMetaClickIdsHeader(JSON.stringify({ fbp: FBP, fbc: FBC }))).toEqual({
      fbp: FBP,
      fbc: FBC,
    });
  });

  it("accepts a single id", () => {
    expect(parseMetaClickIdsHeader(JSON.stringify({ fbp: FBP }))).toEqual({ fbp: FBP });
  });

  it("accepts an fbc with a Parameter Builder suffix", () => {
    const fbc = "fb.1.1700000000000.AbC-_d.AQYBAQIA";
    expect(parseMetaClickIdsHeader(JSON.stringify({ fbc }))).toEqual({ fbc });
  });

  it("keeps a value at the length cap", () => {
    const prefix = "fb.1.1700000000000.";
    const fbc = prefix + "a".repeat(256 - prefix.length);
    expect(parseMetaClickIdsHeader(JSON.stringify({ fbc }))).toEqual({ fbc });
  });

  it.each([
    ["not json", "{fbp"],
    ["an empty object", "{}"],
    ["an empty value", JSON.stringify({ fbp: "" })],
    ["a non-string", JSON.stringify({ fbp: 5 })],
    ["unexpected characters", JSON.stringify({ fbp: "fb.1.1700000000000.2 3;x" })],
    ["a value not starting with fb.", JSON.stringify({ fbp: "xx.1.1700000000000.123" })],
    ["a missing part", JSON.stringify({ fbp: "fb.1.1700000000000" })],
    ["a short creation time", JSON.stringify({ fbp: "fb.1.12345.123" })],
    ["an over-long value", JSON.stringify({ fbc: `fb.1.1700000000000.${"a".repeat(257)}` })],
    ["an extra key", JSON.stringify({ fbp: FBP, email: "a@b.c" })],
    ["a null value", JSON.stringify({ fbp: null })],
  ])("drops Meta cookies with %s", (_label, value) => {
    expect(parseMetaClickIdsHeader(value)).toBeUndefined();
  });

  it("returns undefined when the header is absent", () => {
    expect(parseMetaClickIdsHeader(undefined)).toBeUndefined();
  });
});
