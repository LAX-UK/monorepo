"use client";

import {
  FONT_STACK_BODY,
  FONT_STACK_HEADING,
  LAX_FOCUS_RING,
  LAX_MARK,
  LAX_MARK_INK,
  LAX_MARK_MIST,
  LAX_PRODUCT_NAMES,
  LAX_RADIUS,
  type LaxBrandProduct,
} from "@auction/branding";
import type * as React from "react";
import { ERROR_STATE_COPY, errorPageDescription, homePageLinkLabel } from "./error-copy.js";
import { GLOBAL_ERROR_PAGE_COLORS } from "./global-error-page-colors.js";

export type GlobalErrorPageProps = {
  /**
   * The mark drawn at the top. Defaults to the plain LAX mark; Bid passes `BID_MARK` (the A holds
   * the gavel). Passed in, not chosen here, so the other products never ship Bid's outline.
   */
  mark?: GlobalErrorPageMark;
  /** The product that failed. It names the sentence and the way home ("Go to the LAX Bid home page"). */
  product: LaxBrandProduct;
  /**
   * "Try again". Usually the `reset` that Next gives `app/global-error.tsx`; an app whose root
   * layout reads the server may pass a full reload instead.
   */
  reset: () => void;
  /** The product's home page. A plain anchor, so the way home is a full page load. */
  homeHref?: string;
  /** Replaces the standard sentence, e.g. the error message in development. */
  description?: string;
  /**
   * Classes for `<html>`, for the app's `next/font` variables (`--font-montserrat` and
   * `--font-outfit`). Without them the page falls back to the brand stacks.
   *
   * The classes alone do not load the fonts. Next emits the `@font-face` rules with the CSS of the
   * module that calls `next/font`, and `global-error.tsx` replaces the root layout, so the root
   * layout's font module never reaches this page. `app/global-error.tsx` must import the app's font
   * objects itself (e.g. `import { montserrat, outfit } from "./fonts"`) and pass
   * `` `${montserrat.variable} ${outfit.variable}` `` here; otherwise the page ships in the fallback
   * stack.
   */
  htmlClassName?: string;
  /**
   * The visitor's saved LAX theme, when they chose one. The root layout's theme bootstrap never
   * runs on this page, so an app with a theme switch reads the saved choice on the client (e.g.
   * `readLaxTheme()`) and passes it here. Without it the page follows the device's setting.
   */
  scheme?: "light" | "dark" | undefined;
};

type Scheme = keyof typeof GLOBAL_ERROR_PAGE_COLORS;

const ROOT = "[data-lax-global-error]";

function schemeVariables(scheme: Scheme): string {
  const c = GLOBAL_ERROR_PAGE_COLORS[scheme];
  return [
    `--ge-page:${c.page}`,
    `--ge-fg:${c.fg}`,
    `--ge-muted:${c.muted}`,
    `--ge-ink-hover:${c.inkHover}`,
    `--ge-ink-pressed:${c.inkPressed}`,
    `--ge-on-ink:${c.onInk}`,
    `--ge-edge:${c.controlEdge}`,
    `--ge-hover:${c.hover}`,
    `--ge-mark-ink:${LAX_MARK_INK[scheme]}`,
    `--ge-mark-mist:${LAX_MARK_MIST}`,
  ].join(";");
}

/**
 * The page's own stylesheet: the colours (for the saved scheme, or else the device's light or
 * dark setting), the actions' background and edge, and their hover, pressed and focus states.
 * Layout and type are inline. The actions' background and border stay out of the inline styles:
 * an inline declaration beats every stylesheet rule, so `:hover` and `:active` could never change
 * them.
 */
const ACTION_RULES = [
  `${ROOT} [data-ge-action="primary"]{background:var(--ge-fg);border:1px solid transparent}`,
  `${ROOT} [data-ge-action="secondary"]{background:transparent;border:1px solid var(--ge-edge)}`,
  `${ROOT} [data-ge-action="primary"]:hover{background:var(--ge-ink-hover)}`,
  `${ROOT} [data-ge-action="primary"]:active{background:var(--ge-ink-pressed)}`,
  `${ROOT} [data-ge-action="secondary"]:hover{background:var(--ge-hover)}`,
  `${ROOT} [data-ge-action]:focus-visible{outline:${LAX_FOCUS_RING.width}px solid var(--ge-fg);outline-offset:${LAX_FOCUS_RING.offset}px}`,
];

const STYLESHEETS: Record<Scheme | "device", string> = {
  device: [
    `${ROOT}{color-scheme:light dark;${schemeVariables("light")}}`,
    `@media (prefers-color-scheme:dark){${ROOT}{${schemeVariables("dark")}}}`,
    ...ACTION_RULES,
  ].join("\n"),
  light: [`${ROOT}{color-scheme:light;${schemeVariables("light")}}`, ...ACTION_RULES].join("\n"),
  dark: [`${ROOT}{color-scheme:dark;${schemeVariables("dark")}}`, ...ACTION_RULES].join("\n"),
};

const color = (name: string, fallback: string) => `var(--ge-${name}, ${fallback})`;
const LIGHT = GLOBAL_ERROR_PAGE_COLORS.light;
const HEADING_FONT = `var(--font-montserrat, ${FONT_STACK_HEADING})`;
const BODY_FONT = `var(--font-outfit, ${FONT_STACK_BODY})`;

const bodyStyle: React.CSSProperties = {
  margin: 0,
  padding: "4rem 1.5rem",
  minHeight: "100vh",
  boxSizing: "border-box",
  background: color("page", LIGHT.page),
  color: color("fg", LIGHT.fg),
  fontFamily: BODY_FONT,
  WebkitFontSmoothing: "antialiased",
};

const actionBase: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minHeight: 44,
  padding: "0 1.5rem",
  boxSizing: "border-box",
  borderRadius: LAX_RADIUS.control.px,
  fontFamily: BODY_FONT,
  fontSize: 14,
  lineHeight: "20px",
  fontWeight: 500,
  textDecoration: "none",
  cursor: "pointer",
};

/** Background and border live in the stylesheet, so the hover and pressed rules can change them. */
const primaryStyle: React.CSSProperties = {
  ...actionBase,
  color: color("on-ink", LIGHT.onInk),
};

const secondaryStyle: React.CSSProperties = {
  ...actionBase,
  color: color("fg", LIGHT.fg),
};

/** A mark's geometry, as `LAX_MARK` and `BID_MARK` in `@auction/branding` give it. */
export type GlobalErrorPageMark = {
  readonly viewBox: string;
  readonly width: number;
  readonly height: number;
  readonly ink: readonly string[];
  readonly mist: readonly string[];
};

/** The mark's drawn height on this page, in pixels; the width follows its own proportions. */
const MARK_HEIGHT = 28;

/**
 * The crash page every client product shows when its root layout fails (`app/global-error.tsx`).
 * That page replaces the root layout, so none of the app's stylesheets, fonts or theme reach it:
 * everything it needs is inline here. It follows the device's light or dark setting, or the
 * visitor's saved theme when the app passes `scheme`.
 *
 * It draws the plain LAX mark, says what failed, and offers "Try again" and the way home. The
 * landmark is a plain `<main>`; the live region is an inner wrapper, so landmark navigation and
 * the skip link still find the main content. Reporting the error stays with the app.
 */
export function GlobalErrorPage({
  product,
  mark = LAX_MARK,
  reset,
  homeHref = "/",
  description,
  htmlClassName,
  scheme,
}: GlobalErrorPageProps) {
  const { title } = ERROR_STATE_COPY.error;
  return (
    <html lang="en-GB" {...(htmlClassName ? { className: htmlClassName } : {})}>
      <head>
        <title>{`${title} · ${LAX_PRODUCT_NAMES[product]}`}</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="color-scheme" content={scheme ?? "light dark"} />
        <style>{STYLESHEETS[scheme ?? "device"]}</style>
      </head>
      <body data-lax-global-error="" style={bodyStyle}>
        <main id="main-content" style={{ maxWidth: "36rem", margin: "0 auto" }}>
          <svg
            data-ge-mark=""
            viewBox={mark.viewBox}
            width={Math.round((MARK_HEIGHT * mark.width) / mark.height)}
            height={MARK_HEIGHT}
            aria-hidden="true"
            focusable="false"
            style={{ display: "block", marginBottom: "2.5rem" }}
          >
            <g fill={color("mark-ink", LAX_MARK_INK.light)}>
              {mark.ink.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
            <g fill={color("mark-mist", LAX_MARK_MIST)}>
              {mark.mist.map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
          </svg>
          {/* The live region sits inside the landmark, so landmark navigation still finds main. */}
          <div role="alert">
            <h1
              style={{
                margin: "0 0 0.75rem",
                fontFamily: HEADING_FONT,
                fontSize: 28,
                lineHeight: "36px",
                fontWeight: 600,
                letterSpacing: "-0.01em",
              }}
            >
              {title}
            </h1>
            <p
              style={{
                margin: 0,
                fontSize: 16,
                lineHeight: "24px",
                color: color("muted", LIGHT.muted),
                overflowWrap: "anywhere",
              }}
            >
              {description ?? errorPageDescription(product)}
            </p>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginTop: "2rem" }}>
            <button type="button" data-ge-action="primary" style={primaryStyle} onClick={reset}>
              {ERROR_STATE_COPY.retry}
            </button>
            <a href={homeHref} data-ge-action="secondary" style={secondaryStyle}>
              {homePageLinkLabel(product)}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
