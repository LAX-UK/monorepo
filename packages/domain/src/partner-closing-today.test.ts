import { describe, expect, it } from "vitest";
import {
  PARTNER_CLOSING_TODAY_EMAIL_ON,
  isPartnerClosingTodayDue,
  partnerClosingTodayEmailKey,
  partnerClosingTodaySettingsNote,
  partnerClosingTodayUkTime,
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

  it("follows British Summer Time", () => {
    const summer = at("2027-07-06T18:00:00Z");
    expect(isPartnerClosingTodayDue(summer, at("2027-07-06T07:59:00Z"))).toBe(false);
    expect(isPartnerClosingTodayDue(summer, at("2027-07-06T08:00:00Z"))).toBe(true);
    expect(partnerClosingTodayUkTime(summer)).toBe("19:00");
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
