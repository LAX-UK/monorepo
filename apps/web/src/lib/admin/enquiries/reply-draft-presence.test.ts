import { describe, expect, it } from "vitest";
import { replyPresenceText } from "./reply-draft-presence";

const NOW = new Date("2026-12-12T11:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const person = (name: string, minutes = 1) => ({ userId: name, name, savedAt: at(minutes) });

describe("replyPresenceText", () => {
  it("says nothing when nobody else is writing", () => {
    expect(replyPresenceText([], NOW)).toBeNull();
  });

  it("names one colleague with when they last saved", () => {
    expect(replyPresenceText([person("Sam", 2)], NOW)).toBe(
      "Sam is writing a reply · saved 2 minutes ago",
    );
    expect(replyPresenceText([person("Sam", 0)], NOW)).toBe(
      "Sam is writing a reply · saved just now",
    );
  });

  it("names two, and counts the rest", () => {
    expect(replyPresenceText([person("Sam"), person("Jo")], NOW)).toBe(
      "Sam and Jo are writing a reply",
    );
    expect(replyPresenceText([person("Sam"), person("Jo"), person("Ali")], NOW)).toBe(
      "Sam, Jo and 1 other is writing a reply",
    );
    expect(
      replyPresenceText([person("Sam"), person("Jo"), person("Ali"), person("Kit")], NOW),
    ).toBe("Sam, Jo and 2 others are writing a reply");
  });
});
