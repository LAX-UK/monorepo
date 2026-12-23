import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The display scheme holds the saleroom projector's colours as tokens. The swap from palette
 * classes to tokens must change no pixel, so every token is checked against the Tailwind palette
 * entry (and strength) it replaces, and the text pairs the room reads are checked for contrast.
 */
const css = readFileSync(join(process.cwd(), "src/lax/display-scheme.css"), "utf8");
const theme = readFileSync(
  createRequire(join(process.cwd(), "../../apps/web/package.json")).resolve(
    "tailwindcss/theme.css",
  ),
  "utf8",
);

/** token → [palette colour, percentage]: the class it replaces is `<utility>-<colour>/<percentage>`. */
const expected: Record<string, [string, number]> = {
  bg: ["neutral-950", 100],
  panel: ["neutral-900", 100],
  "panel-90": ["neutral-900", 90],
  "panel-70": ["neutral-900", 70],
  "panel-60": ["neutral-900", 60],
  "panel-50": ["neutral-900", 50],
  "inset-40": ["neutral-950", 40],
  thumb: ["neutral-800", 100],
  "dim-50": ["neutral-700", 50],
  "chip-10": ["neutral-100", 10],
  fg: ["white", 100],
  "fg-90": ["white", 90],
  "fg-85": ["white", 85],
  "fg-80": ["white", 80],
  "fg-70": ["white", 70],
  "fg-60": ["white", 60],
  "fg-55": ["white", 55],
  "fg-50": ["white", 50],
  "fg-45": ["white", 45],
  "fg-40": ["white", 40],
  "fill-5": ["white", 5],
  "fill-10": ["white", 10],
  "line-10": ["white", 10],
  "line-15": ["white", 15],
  "line-20": ["white", 20],
  "good-bg": ["emerald-500", 20],
  "good-fg": ["emerald-100", 100],
  "good-line": ["emerald-400", 40],
  "good-soft-bg": ["emerald-500", 10],
  "good-soft-line": ["emerald-400", 30],
  "good-note": ["emerald-200", 80],
  "good-wash": ["emerald-600", 30],
  "warn-bg": ["amber-500", 20],
  "warn-fg": ["amber-100", 100],
  "warn-line": ["amber-400", 40],
  "warn-note": ["amber-300", 100],
  "bad-fg": ["red-300", 100],
};

function paletteValue(name: string): string {
  const match = new RegExp(`--color-${name}:\\s*([^;]+);`).exec(theme);
  const value = match?.[1]?.trim();
  if (!value) throw new Error(`Tailwind has no ${name}`);
  return value;
}

/** The value a token is declared with: a colour, or Tailwind's own `colour/NN` mix. */
function declared(name: string): { colour: string; percent: number } {
  const match = new RegExp(`--lax-display-${name}:\\s*([^;]+);`).exec(css);
  const value = match?.[1]?.trim();
  if (!value) throw new Error(`--lax-display-${name} is not declared`);
  const mix = /^color-mix\(in oklab, (.+) (\d+)%, transparent\)$/.exec(value);
  return mix
    ? { colour: mix[1] as string, percent: Number(mix[2]) }
    : { colour: value, percent: 100 };
}

type Rgb = [number, number, number];

function toRgb(value: string): Rgb {
  if (value.startsWith("#")) {
    const hex =
      value.length === 4 ? [...value.slice(1)].map((c) => c + c).join("") : value.slice(1);
    return [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;
  }
  const parts = /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)$/.exec(value);
  if (!parts) throw new Error(`Cannot read ${value}`);
  const [l, c, h] = [Number(parts[1]) / 100, Number(parts[2]), (Number(parts[3]) * Math.PI) / 180];
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  return lin.map((v) => {
    const clamped = Math.min(1, Math.max(0, v));
    const s = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055;
    return Math.round(s * 255);
  }) as Rgb;
}

function over(token: string, base: Rgb): Rgb {
  const { colour, percent } = declared(token);
  const rgb = toRgb(colour);
  return rgb.map((c, i) => c * (percent / 100) + (base[i] ?? 0) * (1 - percent / 100)) as Rgb;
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

describe("display scheme values", () => {
  it("is scoped to the display scheme and keeps the dark colour scheme", () => {
    expect(css).toMatch(/\[data-lax-scheme="display"\] \{\s*color-scheme: dark;/);
  });

  it("declares exactly the tokens listed here", () => {
    const names = [...css.matchAll(/^ {2}--lax-display-([\w-]+):/gm)].map((m) => m[1]);
    expect(names.sort()).toEqual(Object.keys(expected).sort());
  });

  for (const [token, [palette, percent]] of Object.entries(expected)) {
    it(`${token} equals ${palette}${percent < 100 ? `/${percent}` : ""}`, () => {
      const value = declared(token);
      expect(toRgb(value.colour)).toEqual(toRgb(paletteValue(palette)));
      expect(value.percent).toBe(percent);
    });

    it(`${token} is named for Tailwind`, () => {
      expect(css).toContain(`--color-lax-display-${token}: var(--lax-display-${token});`);
    });
  }
});

describe("display scheme contrast", () => {
  const bg = toRgb(declared("bg").colour);
  const panel = over("panel", bg);

  it("main text and the good, warn and bad text read at 4.5:1 on the ground", () => {
    for (const token of [
      "fg",
      "fg-90",
      "fg-85",
      "fg-80",
      "fg-70",
      "good-fg",
      "warn-note",
      "bad-fg",
    ]) {
      expect(contrast(over(token, bg), bg), token).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("main and secondary text read at 4.5:1 on a panel", () => {
    for (const token of ["fg", "fg-90", "fg-85", "fg-80", "fg-70", "fg-60"]) {
      expect(contrast(over(token, panel), panel), token).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the status pills read at 4.5:1 on their own fill", () => {
    for (const [fg, fill] of [
      ["good-fg", "good-bg"],
      ["warn-fg", "warn-bg"],
      ["fg-70", "fill-10"],
    ] as const) {
      const ground = over(fill, bg);
      expect(contrast(over(fg, ground), ground), `${fg} on ${fill}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("the quietest text (labels at 40 to 55 per cent) keeps 3:1 on the ground", () => {
    for (const token of ["fg-55", "fg-50", "fg-45", "fg-40"]) {
      expect(contrast(over(token, bg), bg), token).toBeGreaterThanOrEqual(3);
    }
  });
});
