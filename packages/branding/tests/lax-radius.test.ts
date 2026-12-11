import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const read = (file: string) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), "utf8");
const preset = read("../public/lax-radius.css");

function declared(token: string): string[] {
  return [...preset.matchAll(new RegExp(`^\\s*${token}:\\s*([^;]+);`, "gm"))].map((m) =>
    (m[1] as string).trim(),
  );
}

describe("the shared radius preset", () => {
  it.each([
    ["--radius-control", "var(--lax-radius-control)"],
    ["--radius-card", "var(--lax-radius-card)"],
    ["--radius-pill", "var(--lax-radius-pill)"],
    ["--radius", "var(--radius-control)"],
    ["--radius-xs", "var(--radius-control)"],
    ["--radius-sm", "var(--radius-control)"],
    ["--radius-md", "var(--radius-control)"],
    ["--radius-lg", "var(--radius-card)"],
    ["--radius-xl", "var(--radius-card)"],
    ["--radius-2xl", "var(--radius-card)"],
  ])("%s is %s, declared once", (token, value) => {
    expect(declared(token)).toEqual([value]);
  });

  it("is one theme block", () => {
    expect(preset.match(/@theme\s*\{/g)).toHaveLength(1);
  });
});

describe("apps do not set their own radius", () => {
  const apps = [
    "../../../apps/web/src/app/globals.css",
    "../../../apps/shop/src/app/base.css",
    "../../../apps/art/src/app/base.css",
    "../../../apps/account/src/app/globals.css",
    "../../../apps/shop-admin/src/app/globals.css",
  ];

  it.each(apps)("%s imports the preset and declares no --radius-* step", (file) => {
    const css = read(file);
    expect(css).toContain('@import "@auction/branding/lax-radius.css";');
    expect(css).not.toMatch(/^\s*--radius(-[a-z0-9]+)?:/m);
  });
});
