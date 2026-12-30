import { describe, expect, it } from "vitest";
import {
  fieldBox,
  pageTitleClass,
  readOnlyBox,
  textLinkClass,
  textLinkInlineClass,
  tooltipClass,
} from "./styles.js";

describe("shared class lists", () => {
  it("are non-empty strings with no stray whitespace", () => {
    for (const list of [
      pageTitleClass,
      tooltipClass,
      readOnlyBox,
      fieldBox,
      textLinkClass,
      textLinkInlineClass,
    ]) {
      expect(typeof list).toBe("string");
      expect(list.length).toBeGreaterThan(0);
      expect(list).toBe(list.trim());
      expect(list).not.toMatch(/\s{2,}/);
    }
  });

  it("keeps links underlined at rest so they never rely on colour alone", () => {
    expect(textLinkClass).toContain("underline");
    expect(textLinkInlineClass).toContain("underline");
    expect(textLinkInlineClass).toContain("text-inherit");
  });

  it("shows the invalid and disabled states on the field box", () => {
    expect(fieldBox).toContain("aria-invalid=true");
    expect(fieldBox).toContain(":disabled");
  });
});
