import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A sticky first column paints an opaque cell over the row, which hides what the row draws on
 * itself. jsdom applies no CSS, so this checks the rule that repaints it (`staff-sticky-cell`);
 * the DataTable and ListPage tests check that the cells carry it.
 */
const css = readFileSync(join(process.cwd(), "src/theme.css"), "utf8");
const rule = /@utility staff-sticky-cell \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
const block = (selector: string) => {
  const start = rule.indexOf(`${selector} {`);
  if (start < 0) return "";
  return rule.slice(start, rule.indexOf("}", start));
};
const squash = (text: string) => text.replace(/\s+/g, " ");

describe("staff-sticky-cell", () => {
  it("is an opaque sticky cell that keeps the row's overlays", () => {
    expect(rule).toContain("position: sticky;");
    expect(rule).toContain("background-color: var(--color-staff-surface);");
    expect(rule).toContain("background-image: inherit;");
  });

  it("repaints the top and bottom of the focused row's ring on every sticky cell", () => {
    const ring = squash(block("tr:focus-visible > &"));
    expect(ring).toContain("inset 0 var(--lax-focus-width) 0 var(--lax-focus)");
    expect(ring).toContain("inset 0 calc(var(--lax-focus-width) * -1) 0 var(--lax-focus)");
  });

  it("repaints the left of the ring on the leading cell", () => {
    const ring = squash(block('tr:focus-visible > &[data-staff-sticky~="lead"]'));
    expect(ring).toContain("inset var(--lax-focus-width) 0 0 var(--lax-focus)");
  });

  it("draws the active row's ink bar on the leading cell, as the row does", () => {
    expect(squash(block('tr[data-active] > &[data-staff-sticky~="lead"]'))).toContain(
      "inset 2px 0 0 var(--color-staff-ink)",
    );
    expect(read("data/data-table.tsx")).toContain("shadow-[inset_2px_0_0_var(--color-staff-ink)]");
  });

  it("keeps the hairline on the trailing sticky cell, under the ring", () => {
    expect(squash(block('&[data-staff-sticky~="edge"]'))).toContain(
      "inset -1px 0 0 var(--color-staff-line)",
    );
    // The ring is listed first, so it paints over the bar and the hairline.
    expect(squash(rule)).toContain(
      "box-shadow: var(--staff-sticky-ring), var(--staff-sticky-lead), var(--staff-sticky-edge);",
    );
  });
});

function read(path: string) {
  return readFileSync(join(process.cwd(), "src", path), "utf8");
}
