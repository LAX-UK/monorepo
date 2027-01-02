/**
 * The lockups at the top of emails, as the vectors the hosted PNGs are rasterised from
 * (`pnpm --filter @auction/branding generate:email-logos`).
 *
 * Mail apps that darken an email never recolour its images, so the light file carries a thin
 * near-white edge around its ink and descriptor: invisible on the white card, and the outline that
 * keeps the lockup readable on a darkened one. The dark file is drawn for a dark surface.
 */
import { type LaxBrandProduct, PRODUCT_ACCENTS_ON_DARK } from "../brand-identity.js";
import {
  type LaxLockupColors,
  type LaxLockupScheme,
  type LockupPath,
  laxLockup,
  laxLockupColors,
  laxMarkWithDescriptor,
  lockupPathElement,
} from "./lockup.js";

/** Email HTML shows each lockup at `width` x `height`; the PNGs are larger so they stay sharp. */
export const EMAIL_LOCKUP_DENSITIES = { "1x": 3, "2x": 6 } as const;

export const EMAIL_LOCKUP_HALO = {
  colour: "#ffffff",
  opacity: 0.9,
  /** How far the edge reaches past the artwork, in display pixels. */
  width: 1.25,
} as const;

type Layout = {
  /** Display height of the artwork itself, without the clear space around it. */
  artHeight: number;
  /** Clear space under the artwork, in display pixels. */
  padBottom: number;
};

/** Clear space that keeps the halo inside the canvas. */
const PAD = 2;

const LAYOUTS: Readonly<Record<LaxBrandProduct, Layout>> = {
  // The deeper foot keeps Bid's gold rule clear of the wordmark.
  bid: { artHeight: 42, padBottom: 6 },
  shop: { artHeight: 47, padBottom: PAD },
  art: { artHeight: 47, padBottom: PAD },
  account: { artHeight: 39, padBottom: PAD },
};

/** Emails name Account in full (".ACCOUNT"); the other products use their lockup as published. */
function artwork(product: LaxBrandProduct) {
  return product === "account" ? laxMarkWithDescriptor("ACCOUNT") : laxLockup(product);
}

function colours(product: LaxBrandProduct, scheme: LaxLockupScheme): LaxLockupColors {
  const published = laxLockupColors(product === "account" ? "account-compact" : product, scheme);
  if (scheme === "light") return published;
  return { ...published, descriptor: PRODUCT_ACCENTS_ON_DARK[product] ?? published.ink };
}

export function emailLockupFileName(
  product: LaxBrandProduct,
  scheme: LaxLockupScheme,
  density: keyof typeof EMAIL_LOCKUP_DENSITIES,
): string {
  const variant = scheme === "dark" ? "-dark" : "";
  return `lax-${product}-email${variant}${density === "2x" ? "@2x" : ""}.png`;
}

/** Display size in email HTML. Both schemes share it, so one can replace the other. */
export function emailLockupSize(product: LaxBrandProduct): { width: number; height: number } {
  const { artHeight, padBottom } = LAYOUTS[product];
  const art = artwork(product);
  return {
    width: Math.ceil((art.width / art.height) * artHeight) + PAD * 2,
    height: PAD + artHeight + padBottom,
  };
}

const round = (value: number): number => Math.round(value * 10000) / 10000;

/** A stroke is scaled with its path, so its width is divided by the path's own scale. */
function haloElement(path: LockupPath, width: number): string {
  const scale = Number(/scale\(([\d.]+)\)/.exec(path.transform ?? "")?.[1] ?? 1);
  return lockupPathElement(path).replace("<path ", `<path stroke-width="${round(width / scale)}" `);
}

/** The SVG to rasterise for one PNG, sized in that file's pixels. */
export function emailLockupSvg(
  product: LaxBrandProduct,
  scheme: LaxLockupScheme,
  density: keyof typeof EMAIL_LOCKUP_DENSITIES,
): string {
  const art = artwork(product);
  const colour = colours(product, scheme);
  const size = emailLockupSize(product);
  const unitsPerPixel = art.height / LAYOUTS[product].artHeight;
  const [, artTop = 0] = art.viewBox.split(" ").map(Number);
  const viewBox = [
    -(size.width * unitsPerPixel - art.width) / 2,
    artTop - PAD * unitsPerPixel,
    size.width * unitsPerPixel,
    size.height * unitsPerPixel,
  ]
    .map(round)
    .join(" ");
  const scale = EMAIL_LOCKUP_DENSITIES[density];
  const group = (fill: string, paths: readonly LockupPath[]) =>
    `<g fill="${fill}">${paths.map(lockupPathElement).join("")}</g>`;
  const strokeWidth = EMAIL_LOCKUP_HALO.width * 2 * unitsPerPixel;
  const halo =
    scheme === "light"
      ? `<g fill="none" stroke="${EMAIL_LOCKUP_HALO.colour}" stroke-linejoin="round" opacity="${EMAIL_LOCKUP_HALO.opacity}">${[
          ...art.ink,
          ...art.descriptorPaths,
        ]
          .map((path) => haloElement(path, strokeWidth))
          .join("")}</g>`
      : "";
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${size.width * scale}" height="${size.height * scale}">`,
    halo,
    group(colour.ink, art.ink),
    group(colour.mist, art.mist),
    group(colour.descriptor, art.descriptorPaths),
    "</svg>",
  ].join("");
}
