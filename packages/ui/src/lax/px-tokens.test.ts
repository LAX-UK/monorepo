import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
const system = read("../branding/public/lax-system.css");
const theme = read("src/lax/theme.css");

const DIALOG_WIDTHS = {
  default: "520px",
  wide: "640px",
  xl: "768px",
  "2xl": "1024px",
  side: "400px",
};

describe("dialog width tokens", () => {
  it.each(Object.entries(DIALOG_WIDTHS))(
    "--lax-dialog-%s is %s and Tailwind reads it",
    (name, px) => {
      expect(system).toContain(`--lax-dialog-${name}: ${px};`);
      expect(theme).toContain(`--container-lax-dialog-${name}: var(--lax-dialog-${name});`);
    },
  );

  it.each(["dialog.tsx", "search-palette.tsx"])("%s has no literal dialog width", (file) => {
    const source = read(`src/lax/${file}`);
    expect(source).not.toMatch(/(?:w|max-w)-\[(?:400|520|640|768|1024)px\]/);
  });

  it("dialog.tsx names every width token", () => {
    const source = read("src/lax/dialog.tsx");
    for (const name of Object.keys(DIALOG_WIDTHS)) expect(source).toContain(`lax-dialog-${name}`);
  });
});

describe("kit type scale and preset dot", () => {
  it("tab detail text uses the kit type classes", () => {
    const source = read("src/lax/tab-panels.tsx");
    expect(source).toContain("text-lax-12");
    expect(source).toContain("md:text-lax-13");
    expect(source).not.toMatch(/text-\[1[23]px\]/);
  });

  it("the preset dot is sized by a token of 18px", () => {
    expect(system).toContain("--lax-preset-dot: 18px;");
    expect(theme).toContain("--spacing-lax-preset-dot: var(--lax-preset-dot);");
    expect(read("src/lax/preset-cards.tsx")).toContain("size-lax-preset-dot");
    expect(read("src/lax/preset-cards.tsx")).not.toContain("size-[18px]");
  });
});
