import { describe, expect, it } from "vitest";
import {
  PARTNER_CLOSING_TODAY_EMAIL_ON,
  isPartnerClosingTodayDue,
  partnerClosingTodayEmailKey,
  partnerClosingTodaySettingsNote,
  partnerClosingTodayUkTime,
  partnerClosingTodayWindowEnd,
} from "./partner-closing-today.js";

const at = (iso: string) => new Date(iso);

describe("isPartnerClosingTodayDue", () => {
  const firstClose = at("2027-01-19T19:00:00Z");

  it("waits for 09:00 UK time on the day of the first close", () => {
    expect(isPartnerClosingTodayDue(firstClose, at("2027-01-18T12:00:00Z"))).toBe(false);
    expect(isPartnerClosingTodayDue(firstClose, at("2027-01-19T08:59:00Z"))).toBe(false);
    expect(isPartnerClosingTodayDue(firstClose, at("2027-01-19T09:00:00Z"))).toBe(true);
    expect(isPartnerClosingTodayDue(firstClose, at("2027-01-19T18:59:00Z"))).toBe(true);
  });

  it("is not sent once lots have started closing", () => {
    expect(isPartnerClosingTodayDue(firstClose, firstClose)).toBe(false);
    expect(isPartnerClosingTodayDue(firstClose, at("2027-01-19T20:00:00Z"))).toBe(false);
  });

  it("currently skips a sale whose first lot closes before 09:00 UK time", () => {
    const early = at("2027-01-19T08:30:00Z");
    for (const now of ["2027-01-18T09:00:00Z", "2027-01-19T00:00:00Z", "2027-01-19T08:29:00Z"]) {
      expect(isPartnerClosingTodayDue(early, at(now))).toBe(false);
    }
    expect(isPartnerClosingTodayDue(early, at("2027-01-19T09:00:00Z"))).toBe(false);
  });

  it("follows British Summer Time", () => {
    const summer = at("2027-07-06T18:00:00Z");
    expect(isPartnerClosingTodayDue(summer, at("2027-07-06T07:59:00Z"))).toBe(false);
    expect(isPartnerClosingTodayDue(summer, at("2027-07-06T08:00:00Z"))).toBe(true);
    expect(partnerClosingTodayUkTime(summer)).toBe("19:00");
  });
});

describe("partnerClosingTodayWindowEnd", () => {
  it("ends with the London day, in winter and in summer", () => {
    expect(partnerClosingTodayWindowEnd(at("2027-01-19T09:05:00Z"))).toEqual(
      at("2027-01-19T23:59:59.999Z"),
    );
    expect(partnerClosingTodayWindowEnd(at("2027-07-06T08:05:00Z"))).toEqual(
      at("2027-07-06T22:59:59.999Z"),
    );
  });
});

describe("the switch", () => {
  it("is off, and the setting says nothing about the email while it is", () => {
    expect(PARTNER_CLOSING_TODAY_EMAIL_ON).toBe(false);
    expect(partnerClosingTodaySettingsNote()).toBeNull();
    expect(partnerClosingTodaySettingsNote(true)).toContain("on the morning lots start closing");
  });

  it("keys one email per person per sale", () => {
    expect(partnerClosingTodayEmailKey("s1", "u1")).toBe("partner_closing_today:s1:u1");
  });
});
