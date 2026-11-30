import { describe, expect, it } from "vitest";
import { accountMenuLabel, accountTriggerName } from "./account-display-name.js";

describe("accountTriggerName", () => {
  it("shows the first name only", () => {
    expect(accountTriggerName("Robert Thorpe-Smith", "r@example.com")).toBe("Robert");
    expect(accountTriggerName("  Ada  ", "a@example.com")).toBe("Ada");
  });

  it("uses the start of the email when there is no name", () => {
    expect(accountTriggerName("", "ada.l@example.com")).toBe("ada.l");
  });
});

describe("accountMenuLabel", () => {
  it("names the menu and who it belongs to", () => {
    expect(accountMenuLabel("Ana Silva")).toBe("Account menu, Ana Silva");
    expect(accountMenuLabel("  ana@example.com ")).toBe("Account menu, ana@example.com");
  });

  it("is plain Account menu when there is no one to name", () => {
    expect(accountMenuLabel("  ")).toBe("Account menu");
  });
});
