import { readFileSync } from "node:fs";
import path from "node:path";
import {
  BID_MARK,
  FONT_STACK_BODY,
  FONT_STACK_HEADING,
  LAX_MARK_INK,
  LAX_MARK_MIST,
  LAX_PRODUCT_NAMES,
  LAX_RADIUS,
} from "@auction/branding";
import { GLOBAL_ERROR_PAGE_COLORS } from "@auction/ui/lax/global-error-page-colors";

/** Where the service worker keeps the page, and the address it caches it under. */
export const OFFLINE_PAGE_PATH = "/offline.html";

export const OFFLINE_PAGE_COPY = {
  title: "You’re offline",
  description: `${LAX_PRODUCT_NAMES.bid} needs a connection to show this page. Check yours, then try again.`,
  retry: "Try again",
} as const;

type Scheme = keyof typeof GLOBAL_ERROR_PAGE_COLORS;

function schemeRules(scheme: Scheme): string {
  const c = GLOBAL_ERROR_PAGE_COLORS[scheme];
  return [
    `--page:${c.page}`,
    `--fg:${c.fg}`,
    `--muted:${c.muted}`,
    `--ink-hover:${c.inkHover}`,
    `--ink-pressed:${c.inkPressed}`,
    `--on-ink:${c.onInk}`,
    `--mark-ink:${LAX_MARK_INK[scheme]}`,
  ].join(";");
}

/** The brand faces' variable Latin files, the same ones `src/app/fonts.ts` self-hosts. */
const BRAND_FONT_DIR = path.resolve(__dirname, "../../../../../packages/branding/fonts");

export const OFFLINE_PAGE_FONTS = [
  { family: "Montserrat", file: "montserrat-latin-wght-normal.woff2" },
  { family: "Outfit", file: "outfit-latin-wght-normal.woff2" },
] as const;

/**
 * Nothing loads offline, and Bid's own font files have hashed addresses the worker does not keep,
 * so the two faces are inlined (about 94 KB together) to keep the page in Montserrat and Outfit.
 */
function fontFaceRule({ family, file }: (typeof OFFLINE_PAGE_FONTS)[number]): string {
  const data = readFileSync(path.join(BRAND_FONT_DIR, file)).toString("base64");
  return `@font-face{font-family:"${family}";src:url("data:font/woff2;base64,${data}") format("woff2");font-weight:100 900;font-style:normal;font-display:swap}`;
}

const STYLES = [
  ...OFFLINE_PAGE_FONTS.map(fontFaceRule),
  `:root{${schemeRules("light")};--mark-mist:${LAX_MARK_MIST};color-scheme:light dark}`,
  `@media (prefers-color-scheme:dark){:root{${schemeRules("dark")}}}`,
  `body{margin:0;padding:4rem 1.5rem;min-height:100vh;box-sizing:border-box;background:var(--page);color:var(--fg);font-family:${FONT_STACK_BODY};-webkit-font-smoothing:antialiased}`,
  "main{max-width:36rem;margin:0 auto}",
  "svg{display:block;margin-bottom:2.5rem}",
  `h1{margin:0 0 .75rem;font-family:${FONT_STACK_HEADING};font-size:28px;line-height:36px;font-weight:600;letter-spacing:-.01em}`,
  "p{margin:0;font-size:16px;line-height:24px;color:var(--muted)}",
  `a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin-top:2rem;padding:0 1.5rem;box-sizing:border-box;border-radius:${LAX_RADIUS.control.px}px;background:var(--fg);color:var(--on-ink);font-size:14px;line-height:20px;font-weight:500;text-decoration:none}`,
  "a:hover{background:var(--ink-hover)}",
  "a:active{background:var(--ink-pressed)}",
  "a:focus-visible{outline:2px solid var(--fg);outline-offset:2px}",
].join("\n");

/** Bid's own mark (the A holds the gavel), 28px tall; the width follows its proportions. */
const MARK_HEIGHT = 28;
const MARK_WIDTH = Math.round((MARK_HEIGHT * BID_MARK.width) / BID_MARK.height);

const mark = [
  `<svg viewBox="${BID_MARK.viewBox}" width="${MARK_WIDTH}" height="${MARK_HEIGHT}" aria-hidden="true" focusable="false">`,
  `<g fill="var(--mark-ink)">${BID_MARK.ink.map((d) => `<path d="${d}"/>`).join("")}</g>`,
  `<g fill="var(--mark-mist)">${BID_MARK.mist.map((d) => `<path d="${d}"/>`).join("")}</g>`,
  "</svg>",
].join("");

/**
 * The page Bid's service worker shows when a page is opened with no connection (CSW-59), in the
 * look of the shared crash page: Bid's own mark, what happened, and "Try again". It is one
 * static file with everything inline (fonts too), since nothing else can load offline. "Try again" is a link
 * to the address it stands in for (an empty href), so it needs no script.
 */
export function renderOfflinePage(): string {
  return [
    "<!doctype html>",
    '<html lang="en-GB">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    '<meta name="color-scheme" content="light dark">',
    `<title>${OFFLINE_PAGE_COPY.title} · ${LAX_PRODUCT_NAMES.bid}</title>`,
    `<style>\n${STYLES}\n</style>`,
    "</head>",
    "<body>",
    '<main id="main-content">',
    mark,
    `<h1>${OFFLINE_PAGE_COPY.title}</h1>`,
    `<p>${OFFLINE_PAGE_COPY.description}</p>`,
    `<a href="">${OFFLINE_PAGE_COPY.retry}</a>`,
    "</main>",
    "</body>",
    "</html>",
    "",
  ].join("\n");
}
