import {
  FONT_STACK_BODY,
  FONT_STACK_HEADING,
  LAX_MARK,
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

const STYLES = [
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

const mark = [
  `<svg viewBox="${LAX_MARK.viewBox}" width="58" height="28" aria-hidden="true" focusable="false">`,
  `<g fill="var(--mark-ink)">${LAX_MARK.ink.map((d) => `<path d="${d}"/>`).join("")}</g>`,
  `<g fill="var(--mark-mist)">${LAX_MARK.mist.map((d) => `<path d="${d}"/>`).join("")}</g>`,
  "</svg>",
].join("");

/**
 * The page Bid's service worker shows when a page is opened with no connection (CSW-59), in the
 * look of the shared crash page: the plain LAX mark, what happened, and "Try again". It is one
 * static file with everything inline, since nothing else can load offline. "Try again" is a link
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
