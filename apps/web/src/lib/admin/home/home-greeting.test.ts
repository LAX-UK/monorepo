import { describe, expect, it } from "vitest";
import { homeGreeting } from "./home-greeting";

describe("homeGreeting", () => {
  it.each([
    ["2026-12-21T07:59:00Z", "Good morning, Alex"],
    ["2026-12-21T11:59:00Z", "Good morning, Alex"],
    ["2026-12-21T12:00:00Z", "Good afternoon, Alex"],
    ["2026-12-21T17:59:00Z", "Good afternoon, Alex"],
    ["2026-12-21T18:00:00Z", "Good evening, Alex"],
    ["2026-12-21T23:30:00Z", "Good evening, Alex"],
  ])("greets at %s with %s (winter, London is GMT)", (at, expected) => {
    expect(homeGreeting(new Date(at), "Alex Morgan")).toBe(expected);
  });

  it("reads the hour in London, not UTC, in summer", () => {
    // 11:30 UTC is 12:30 BST: afternoon.
    expect(homeGreeting(new Date("2026-07-01T11:30:00Z"), "Alex")).toBe("Good afternoon, Alex");
    // 23:30 UTC on 30 June is 00:30 BST on 1 July: morning.
    expect(homeGreeting(new Date("2026-06-30T23:30:00Z"), "Alex")).toBe("Good morning, Alex");
  });

  it.each([null, undefined, "", "   "])("is plain Home when the name is %j", (name) => {
    expect(homeGreeting(new Date("2026-12-21T09:00:00Z"), name)).toBe("Home");
  });
});
