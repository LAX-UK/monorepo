import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/lax/live-dot.css"), "utf8");
const theme = readFileSync(join(process.cwd(), "src/lax/theme.css"), "utf8");

describe("the live-dot pulse (TCM-23)", () => {
  it("is loaded with the kit theme", () => {
    expect(theme).toContain('@import "./live-dot.css";');
  });

  it("breathes opacity only, on the pulse token, with no expanding ring", () => {
    const keyframes = css.slice(css.indexOf("@keyframes lax-live-dot-pulse"));
    const body = keyframes.slice(0, keyframes.indexOf("\n}\n"));
    expect(body).toMatch(/opacity:\s*1;/);
    expect(body).toMatch(/opacity:\s*0\.3;/);
    expect(body).not.toMatch(/transform|scale|width|height/);
    expect(css).toMatch(
      /\.lax-live-dot-pulse\s*\{\s*animation:\s*lax-live-dot-pulse var\(--lax-motion-pulse\) var\(--lax-ease-out\) infinite;/,
    );
  });

  it("holds still under reduced motion, unless the in-app switch allows motion", () => {
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*:root:not\(\[data-reduce-motion="force-allow"\]\) \.lax-live-dot-pulse\s*\{\s*animation:\s*none;/,
    );
    expect(css).toMatch(
      /:root\[data-reduce-motion="force-reduce"\] \.lax-live-dot-pulse\s*\{\s*animation:\s*none;/,
    );
  });
});
