import { describe, expect, it } from "vitest";
import { startOfMonth, startOfWeek } from "./day-zoned.js";

const LONDON = "Europe/London";
const iso = (date: Date) => date.toISOString();

describe("startOfWeek", () => {
  it("is Monday 00:00 in the zone, not in UTC", () => {
    // Wed 24 Feb 2027, winter: GMT, so Monday 22 Feb 00:00 is 00:00Z.
    expect(iso(startOfWeek(new Date("2027-02-24T19:12:00Z"), LONDON))).toBe(
      "2027-02-22T00:00:00.000Z",
    );
    // Mon 12 Jul 2027 00:30 BST is still Sunday in UTC; the week starts that same Monday.
    expect(iso(startOfWeek(new Date("2027-07-11T23:30:00Z"), LONDON))).toBe(
      "2027-07-11T23:00:00.000Z",
    );
  });

  it("treats Sunday as the end of the week, not the start of the next", () => {
    expect(iso(startOfWeek(new Date("2027-02-28T23:59:00Z"), LONDON))).toBe(
      "2027-02-22T00:00:00.000Z",
    );
  });

  it("holds either side of the March change to BST", () => {
    // Clocks go forward on Sun 28 Mar 2027 at 01:00 GMT. The week began on Mon 22 Mar in GMT.
    expect(iso(startOfWeek(new Date("2027-03-28T00:30:00Z"), LONDON))).toBe(
      "2027-03-22T00:00:00.000Z",
    );
    expect(iso(startOfWeek(new Date("2027-03-28T01:30:00Z"), LONDON))).toBe(
      "2027-03-22T00:00:00.000Z",
    );
    // The next Monday starts in BST, so 00:00 London is 23:00Z the evening before.
    expect(iso(startOfWeek(new Date("2027-03-29T10:00:00Z"), LONDON))).toBe(
      "2027-03-28T23:00:00.000Z",
    );
  });

  it("holds either side of the October change back to GMT", () => {
    // Clocks go back on Sun 31 Oct 2027 at 02:00 BST. The week began on Mon 25 Oct in BST.
    expect(iso(startOfWeek(new Date("2027-10-31T00:30:00Z"), LONDON))).toBe(
      "2027-10-24T23:00:00.000Z",
    );
    expect(iso(startOfWeek(new Date("2027-10-31T03:30:00Z"), LONDON))).toBe(
      "2027-10-24T23:00:00.000Z",
    );
    expect(iso(startOfWeek(new Date("2027-11-01T10:00:00Z"), LONDON))).toBe(
      "2027-11-01T00:00:00.000Z",
    );
  });
});

describe("startOfMonth", () => {
  it("is the 1st at 00:00 in the zone", () => {
    expect(iso(startOfMonth(new Date("2027-02-24T19:12:00Z"), LONDON))).toBe(
      "2027-02-01T00:00:00.000Z",
    );
    expect(iso(startOfMonth(new Date("2027-07-20T12:00:00Z"), LONDON))).toBe(
      "2027-06-30T23:00:00.000Z",
    );
  });

  it("reads the month in the zone at the month edge", () => {
    // 23:30Z on 31 Jul is already 00:30 on 1 Aug in London.
    expect(iso(startOfMonth(new Date("2027-07-31T23:30:00Z"), LONDON))).toBe(
      "2027-07-31T23:00:00.000Z",
    );
    expect(iso(startOfMonth(new Date("2027-07-31T22:30:00Z"), LONDON))).toBe(
      "2027-06-30T23:00:00.000Z",
    );
  });

  it("holds around the clock changes", () => {
    // March: 1 Mar is GMT; a day after the change, the month still starts on 1 Mar at 00:00Z.
    expect(iso(startOfMonth(new Date("2027-03-29T10:00:00Z"), LONDON))).toBe(
      "2027-03-01T00:00:00.000Z",
    );
    // April starts in BST.
    expect(iso(startOfMonth(new Date("2027-04-01T00:30:00Z"), LONDON))).toBe(
      "2027-03-31T23:00:00.000Z",
    );
    // October: 1 Oct is BST, and the month is still October after clocks go back.
    expect(iso(startOfMonth(new Date("2027-10-31T03:30:00Z"), LONDON))).toBe(
      "2027-09-30T23:00:00.000Z",
    );
    expect(iso(startOfMonth(new Date("2027-11-01T10:00:00Z"), LONDON))).toBe(
      "2027-11-01T00:00:00.000Z",
    );
  });
});
