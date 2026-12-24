import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Lot page feedback (docs/design/motion-coverage.md, MC8): every cue is CSS on tokens, opacity
 * only, and there is none under reduced motion.
 */
const dir = import.meta.dirname;
const read = (file: string) => readFileSync(join(dir, file), "utf8");
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const FEEDBACK = strip(read("lot-feedback.css"));
const FLAT = FEEDBACK.replace(/\s+/g, " ");
const SWEEP = strip(read("hover-sweep.css"));
const SLOT = readFileSync(join(dir, "../components/marketing/countdown-fade-slot.tsx"), "utf8");

describe("lot feedback (lot-feedback.css)", () => {
  it("times every cue on a token, never a literal", () => {
    expect(FEEDBACK).not.toMatch(/\d(ms|s)\b(?!\))/);
    expect(FEEDBACK).toContain("var(--lax-motion-highlight)");
    expect(FEEDBACK).toContain("var(--lax-motion-enter)");
    expect(FEEDBACK).not.toMatch(/duration:\s*\d/);
  });

  it("moves nothing: the tints animate opacity from a layer, and no layout, colour or shadow", () => {
    for (const frames of FEEDBACK.matchAll(/@keyframes [\w-]+\s*\{([\s\S]*?\n\})/g)) {
      expect(frames[1]).toMatch(/opacity:\s*1/);
      expect(frames[1]).not.toMatch(
        /width|height|margin|padding|inset|top|left|transform|background|color|shadow|filter/,
      );
    }
    expect(FEEDBACK).toMatch(/::before\s*\{[^}]*opacity:\s*0;/);
    expect(FEEDBACK).not.toMatch(/transition/);
  });

  it("names the highlight token for every tint, and the enter token for the placed state", () => {
    expect(FLAT).toContain(
      ':is([data-clock-tint="1"], [data-bid-tint="1"])::before { animation: lot-tint-a var(--lax-motion-highlight) var(--lax-ease-out); }',
    );
    expect(FLAT).toContain(
      ':is([data-clock-tint="2"], [data-bid-tint="2"])::before { animation: lot-tint-b var(--lax-motion-highlight) var(--lax-ease-out); }',
    );
    expect(FLAT).toContain(
      "[data-bid-placed] { animation: lax-fade-in var(--lax-motion-enter) var(--lax-ease-out) backwards; }",
    );
  });

  it("draws no tint under reduced motion: the OS setting and Bid's switch", () => {
    const tints = ":is([data-clock-tint], [data-bid-tint])::before";
    expect(FLAT).toContain(
      `@media (prefers-reduced-motion: reduce) { :root:not([data-reduce-motion="force-allow"]) ${tints} { animation: none; } }`,
    );
    expect(FLAT).toContain(
      `:root[data-reduce-motion="force-reduce"] ${tints} { animation: none; }`,
    );
  });

  it("is imported by the app", () => {
    expect(readFileSync(join(dir, "../app/globals.css"), "utf8")).toContain(
      "../styles/lot-feedback.css",
    );
  });
});

describe("the countdown slot", () => {
  it("never transitions its width: the space switches at once and only opacity fades", () => {
    expect(SLOT).toContain("transition-opacity");
    expect(SLOT).not.toMatch(/transition-\[/);
    expect(SLOT).not.toMatch(/max-width/);
    expect(SLOT).not.toMatch(/duration-|ease-/);
  });

  it("fades on the enter token, through the hover sweep", () => {
    expect(SWEEP).toMatch(
      /span\[class~="inline-block"\]\[class~="overflow-hidden"\]\[class~="transition-opacity"\]\s*\)\s*\{\s*--tw-duration: var\(--lax-motion-enter\);/,
    );
  });
});
