import { describe, expect, it } from "vitest";
import {
  PARTNER_CLOSING_TODAY_EMAIL_ON,
  isPartnerClosingTodayDue,
  partnerClosingDay,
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

  it("follows British Summer Time", () => {
    const summer = at("2027-07-06T18:00:00Z");
    expect(isPartnerClosingTodayDue(summer, at("2027-07-06T07:59:00Z"))).toBe(false);
    expect(isPartnerClosingTodayDue(summer, at("2027-07-06T08:00:00Z"))).toBe(true);
    expect(partnerClosingTodayUkTime(summer)).toBe("19:00");
  });
});

/** 09:00 UK time is 09:00Z in winter and 08:00Z in summer. */
describe.each([
  { season: "GMT", eve: "2027-01-18", day: "2027-01-19", offset: "Z" },
  { season: "BST", eve: "2027-07-05", day: "2027-07-06", offset: "+01:00" },
])("an early first close, $season", ({ eve, day, offset }) => {
  const uk = (date: string, time: string) => at(`${date}T${time}:00${offset}`);

  it.each(["08:30", "09:00"])("a %s close is due from 09:00 the day before", (time) => {
    const firstClose = uk(day, time);
    expect(isPartnerClosingTodayDue(firstClose, uk(eve, "08:59"))).toBe(false);
    for (const now of [uk(eve, "09:00"), uk(eve, "23:59"), uk(day, "00:00"), uk(day, "08:29")]) {
      expect(isPartnerClosingTodayDue(firstClose, now)).toBe(true);
    }
    expect(isPartnerClosingTodayDue(firstClose, firstClose)).toBe(false);
  });

  it("a 09:01 close waits for the day itself", () => {
    const firstClose = uk(day, "09:01");
    expect(isPartnerClosingTodayDue(firstClose, uk(eve, "09:00"))).toBe(false);
    expect(isPartnerClosingTodayDue(firstClose, uk(day, "08:59"))).toBe(false);
    expect(isPartnerClosingTodayDue(firstClose, uk(day, "09:00"))).toBe(true);
    expect(isPartnerClosingTodayDue(firstClose, firstClose)).toBe(false);
  });

  it("names the day as seen from the London day of sending", () => {
    const firstClose = uk(day, "08:30");
    expect(partnerClosingDay(firstClose, uk(eve, "09:00"))).toBe("tomorrow");
    expect(partnerClosingDay(firstClose, uk(eve, "23:59"))).toBe("tomorrow");
    expect(partnerClosingDay(firstClose, uk(day, "00:00"))).toBe("today");
  });
});

describe("the day before across a clock change", () => {
  it("goes at 09:00 on the clock of the day before", () => {
    // Clocks go forward on Sunday 28 March and back on Sunday 31 October 2027.
    const spring = at("2027-03-28T08:30:00+01:00");
    expect(isPartnerClosingTodayDue(spring, at("2027-03-27T08:59:00Z"))).toBe(false);
    expect(isPartnerClosingTodayDue(spring, at("2027-03-27T09:00:00Z"))).toBe(true);
    const autumn = at("2027-10-31T08:30:00Z");
    expect(isPartnerClosingTodayDue(autumn, at("2027-10-30T07:59:00Z"))).toBe(false);
    expect(isPartnerClosingTodayDue(autumn, at("2027-10-30T08:00:00Z"))).toBe(true);
  });
});

describe("partnerClosingTodayWindowEnd", () => {
  it("reaches 09:00 UK time tomorrow, in winter, in summer and across a clock change", () => {
    expect(partnerClosingTodayWindowEnd(at("2027-01-19T09:05:00Z"))).toEqual(
      at("2027-01-20T09:00:00Z"),
    );
    expect(partnerClosingTodayWindowEnd(at("2027-07-06T08:05:00Z"))).toEqual(
      at("2027-07-07T08:00:00Z"),
    );
    expect(partnerClosingTodayWindowEnd(at("2027-03-27T09:05:00Z"))).toEqual(
      at("2027-03-28T08:00:00Z"),
    );
  });
});

describe("the switch", () => {
  it("is off, and the setting says nothing about the email while it is", () => {
    expect(PARTNER_CLOSING_TODAY_EMAIL_ON).toBe(false);
    expect(partnerClosingTodaySettingsNote()).toBeNull();
    expect(partnerClosingTodaySettingsNote(true)).toContain(
      "on the morning lots start closing or the morning before",
    );
  });

  it("keys one email per person per sale", () => {
    expect(partnerClosingTodayEmailKey("s1", "u1")).toBe("partner_closing_today:s1:u1");
  });
});
