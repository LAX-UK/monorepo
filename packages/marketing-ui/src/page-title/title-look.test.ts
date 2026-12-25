import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TITLE_ACTION_CLASS } from "./title-action-class.js";
import {
  AFTER_LIVE_PICTURE_TITLE,
  AFTER_PICTURE_TITLE,
  OBJECT_FIGURE,
  OBJECT_TEXT,
  TITLE_LOOKS,
  UNDER_HEADER,
  afterTitleSpace,
} from "./title-look.js";

const source = (file: string) =>
  readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");

/**
 * Tailwind finds classes by scanning source text, so a class built from an interpolated
 * fragment is never generated. Every state class must appear in the source exactly as used.
 */
function stateClasses(values: readonly string[]): string[] {
  return values.flatMap((value) =>
    value.split(/\s+/).filter((cls) => cls.includes("data-title-picture")),
  );
}

describe("page title state classes", () => {
  it("writes every failed-picture class out in full in title-look.ts", () => {
    const text = source("./title-look.ts");
    const classes = stateClasses([
      ...Object.values(TITLE_LOOKS).flatMap(Object.values),
      UNDER_HEADER,
      OBJECT_TEXT,
      OBJECT_FIGURE,
    ]);
    expect(classes.length).toBeGreaterThan(10);
    for (const cls of classes) expect(text, cls).toContain(cls);
  });

  it("keeps the failed-picture classes out of the component file", () => {
    expect(source("../marketing-page-title.tsx")).not.toContain("data-title-picture");
  });

  it("writes every on-photo action class out in full in title-action-class.ts", () => {
    const text = source("./title-action-class.ts");
    for (const cls of stateClasses(Object.values(TITLE_ACTION_CLASS))) {
      expect(text, cls).toContain(cls);
    }
  });
});

describe("afterTitleSpace", () => {
  it("keeps the shared space only for a live picture", () => {
    expect(afterTitleSpace("picture")).toBe(AFTER_LIVE_PICTURE_TITLE);
    expect(afterTitleSpace("picture", "pt-4")).toBe(AFTER_LIVE_PICTURE_TITLE);
  });

  it("adds no space after a failed picture, whatever the page's no-picture look", () => {
    expect(afterTitleSpace("failed")).toBe("");
    expect(afterTitleSpace("failed", AFTER_PICTURE_TITLE)).toBe("");
  });

  it("keeps the page's own no-picture look when there is no picture", () => {
    expect(afterTitleSpace("none")).toBe("");
    expect(afterTitleSpace("none", AFTER_PICTURE_TITLE)).toBe(AFTER_PICTURE_TITLE);
  });

  it("carries the same values as AFTER_PICTURE_TITLE, written out for Tailwind", () => {
    const [mobile, desktop] = AFTER_PICTURE_TITLE.split(" ") as [string, string];
    const [m, d] = AFTER_LIVE_PICTURE_TITLE.split(" ") as [string, string];
    expect(m.endsWith(`]:${mobile}`)).toBe(true);
    expect(d.startsWith("md:") && d.endsWith(`]:${desktop.replace("md:", "")}`)).toBe(true);
    expect(source("./title-look.ts")).toContain(AFTER_LIVE_PICTURE_TITLE);
  });
});
