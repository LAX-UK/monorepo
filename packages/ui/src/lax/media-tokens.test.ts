import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The on-media tokens (K6) sit on pictures nobody has seen yet, so each is checked against the two
 * extremes: a pure white picture (the hardest for light text) and a pure black one. The scrim and
 * chip are translucent, so they are laid over the picture first, then the text over that.
 */
// The values live once in lax-system.css; theme.css maps them for Tailwind and holds the utilities.
const css = readFileSync(join(process.cwd(), "../branding/public/lax-system.css"), "utf8");
const theme = readFileSync(join(process.cwd(), "src/lax/theme.css"), "utf8");

type Rgb = [number, number, number];
type Colour = { rgb: Rgb; alpha: number };

function pair(name: string): { light: Colour; dark: Colour } {
  const match = new RegExp(`--lax-${name}:\\s*light-dark\\(([^;]+)\\);`).exec(css);
  const body = match?.[1];
  if (!body) throw new Error(`--lax-${name} is not a light-dark value`);
  const parts = body.match(/rgb\([^)]*\)|#[0-9a-f]{6}/gi);
  if (!parts || parts.length !== 2) throw new Error(`--lax-${name} is not a light/dark pair`);
  return { light: parse(parts[0] as string), dark: parse(parts[1] as string) };
}

function parse(value: string): Colour {
  if (value.startsWith("#")) {
    return {
      rgb: [1, 3, 5].map((i) => Number.parseInt(value.slice(i, i + 2), 16)) as Rgb,
      alpha: 1,
    };
  }
  const parts = /rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\s*\)/.exec(value);
  if (!parts) throw new Error(`Cannot read ${value}`);
  return {
    rgb: [Number(parts[1]), Number(parts[2]), Number(parts[3])],
    alpha: parts[4] ? Number(parts[4]) : 1,
  };
}

function over(top: Colour, base: Rgb): Rgb {
  return top.rgb.map((c, i) => c * top.alpha + (base[i] ?? 0) * (1 - top.alpha)) as Rgb;
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const WHITE: Rgb = [255, 255, 255];
const BLACK: Rgb = [0, 0, 0];
const pictures = { white: WHITE, black: BLACK } as const;
const schemes = ["light", "dark"] as const;

describe("on-media tokens", () => {
  it("are declared as light and dark pairs", () => {
    for (const name of ["on-media", "on-media-muted", "media-scrim", "media-chip"]) {
      const { light, dark } = pair(name);
      expect(light.rgb.length).toBe(3);
      expect(dark.rgb.length).toBe(3);
    }
  });

  it("are named for Tailwind", () => {
    for (const name of ["on-media", "on-media-muted", "media-scrim", "media-chip"]) {
      expect(theme).toContain(`--color-lax-${name}: var(--lax-${name});`);
    }
  });

  it("give the scrim and the chip a stronger dark scheme", () => {
    for (const name of ["media-scrim", "media-chip"]) {
      const { light, dark } = pair(name);
      expect(dark.alpha).toBeGreaterThan(light.alpha);
    }
  });

  for (const scheme of schemes) {
    for (const [pictureName, picture] of Object.entries(pictures)) {
      describe(`${scheme} scheme over a ${pictureName} picture`, () => {
        for (const surface of ["media-scrim", "media-chip"] as const) {
          for (const text of ["on-media", "on-media-muted"] as const) {
            it(`${text} on ${surface} keeps 4.5:1`, () => {
              const ground = over(pair(surface)[scheme], picture);
              const ink = pair(text)[scheme];
              expect(contrast(over(ink, ground), ground)).toBeGreaterThanOrEqual(4.5);
            });
          }
        }
      });
    }
  }

  it("keep the muted line a step below the main text", () => {
    for (const scheme of schemes) {
      const ground = over(pair("media-scrim")[scheme], WHITE);
      const main = contrast(over(pair("on-media")[scheme], ground), ground);
      const muted = contrast(over(pair("on-media-muted")[scheme], ground), ground);
      expect(muted).toBeLessThan(main);
    }
  });
});

describe("media scrim utilities", () => {
  it("draw from clear to the scrim, dense at the named edge", () => {
    expect(theme).toMatch(
      /@utility lax-media-scrim-b \{\s*background-image: linear-gradient\(to bottom, transparent, var\(--lax-media-scrim\)\);/,
    );
    expect(theme).toMatch(
      /@utility lax-media-scrim-t \{\s*background-image: linear-gradient\(to top, transparent, var\(--lax-media-scrim\)\);/,
    );
  });
});
