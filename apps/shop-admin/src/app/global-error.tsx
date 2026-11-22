"use client";

import {
  ROOT_ERROR_COPY,
  type RootErrorProps,
  useRootErrorRecovery,
} from "@/components/root-error/root-error-panel.client";
import { LaxIllustration } from "@auction/ui/components/lax-illustration";

/**
 * Replaces the root layout when it throws, so nothing the layout loads can be relied on: not
 * globals.css, not next/font, not the theme cookie. The page carries its own styles, with the staff
 * token values written out, and follows the device setting for light or dark. It draws the same
 * panel as `app/error.tsx` (kit `ErrorState` and `StaffButton`).
 */
export default function GlobalError({ error }: RootErrorProps) {
  const { signInHref } = useRootErrorRecovery(error);
  return (
    <html lang="en-GB">
      <head>
        <title>{ROOT_ERROR_COPY.title}</title>
        <meta name="robots" content="noindex, nofollow" />
        <meta name="color-scheme" content="light dark" />
        <style>{GLOBAL_ERROR_CSS}</style>
      </head>
      <body className="ge-body">
        <main id="main" className="ge-main">
          <div className="ge-card">
            <div role="alert" className="ge-state">
              <LaxIllustration name="askew" size="compact" className="ge-art" />
              <div className="ge-copy">
                <h1 className="ge-title">{ROOT_ERROR_COPY.title}</h1>
                <p className="ge-text">{ROOT_ERROR_COPY.description}</p>
              </div>
              <div className="ge-actions">
                {/* The root layout threw, so there is no layout to refresh into: load afresh. */}
                <button
                  type="button"
                  className="ge-button ge-primary"
                  onClick={() => window.location.reload()}
                >
                  {ROOT_ERROR_COPY.retry}
                </button>
                <a className="ge-button ge-secondary" href={signInHref}>
                  {ROOT_ERROR_COPY.signIn}
                </a>
              </div>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}

/**
 * The staff tokens' values (packages/branding lax-system.css) and the kit's state and button
 * metrics, written out. Montserrat and Outfit are used when the device has them; otherwise the
 * system face, as in the staff font stack.
 */
const GLOBAL_ERROR_CSS = `
:root {
  color-scheme: light;
  --ge-canvas: #f7f7f6; --ge-surface: #ffffff; --ge-line: #e5e5e3; --ge-line-strong: #d0d0ce;
  --ge-fg: #181a1a; --ge-muted: #5b5e5e; --ge-ink-hover: #323535; --ge-ink-pressed: #000000;
  --ge-on-ink: #ffffff; --ge-hover: rgb(16 18 18 / 0.045); --ge-pressed: rgb(16 18 18 / 0.08);
  --ge-shadow-xs: 0 1px 1px rgb(16 18 18 / 0.05);
}
@media (prefers-color-scheme: dark) {
  :root {
    color-scheme: dark;
    --ge-canvas: #111313; --ge-surface: #181a1a; --ge-line: #2b2e2e; --ge-line-strong: #3d4141;
    --ge-fg: #ededeb; --ge-muted: #a4a7a7; --ge-ink-hover: #ffffff; --ge-ink-pressed: #d6d6d4;
    --ge-on-ink: #111313; --ge-hover: rgb(255 255 255 / 0.055); --ge-pressed: rgb(255 255 255 / 0.09);
    --ge-shadow-xs: 0 1px 1px rgb(0 0 0 / 0.3);
  }
}
*, *::before, *::after { box-sizing: border-box; }
.ge-body {
  margin: 0; min-height: 100vh; background: var(--ge-canvas); color: var(--ge-fg);
  font-family: Outfit, Montserrat, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
}
.ge-main { display: flex; min-height: 100vh; align-items: center; justify-content: center; padding: 48px 16px; }
.ge-card { width: 100%; max-width: 512px; border: 1px solid var(--ge-line); border-radius: 12px; background: var(--ge-surface); }
.ge-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 48px 24px; text-align: center; }
.ge-art { display: block; width: 96px; height: auto; margin-bottom: 4px; color: var(--ge-muted); }
.ge-copy { display: flex; max-width: 384px; flex-direction: column; gap: 4px; }
.ge-title {
  margin: 0; font-family: Montserrat, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  font-size: 14px; line-height: 20px; font-weight: 600; text-wrap: balance;
}
.ge-text { margin: 0; font-size: 13px; line-height: 20px; color: var(--ge-muted); text-wrap: pretty; }
.ge-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; margin-top: 4px; }
.ge-button {
  display: inline-flex; height: 36px; align-items: center; justify-content: center; padding: 0 14px;
  border: 0; border-radius: 6px; font: inherit; font-size: 13px; line-height: 20px; font-weight: 500;
  white-space: nowrap; text-decoration: none; cursor: pointer;
  transition: background-color 150ms ease-out, border-color 150ms ease-out, color 150ms ease-out;
}
.ge-button:focus-visible { outline: 2px solid var(--ge-fg); outline-offset: 2px; }
@media (pointer: coarse) { .ge-button { min-height: 44px; min-width: 44px; } }
.ge-primary { background: var(--ge-fg); color: var(--ge-on-ink); }
.ge-primary:hover { background: var(--ge-ink-hover); }
.ge-primary:active { background: var(--ge-ink-pressed); }
.ge-secondary { border: 1px solid var(--ge-line-strong); background: var(--ge-surface); color: var(--ge-fg); box-shadow: var(--ge-shadow-xs); }
.ge-secondary:hover { background-image: linear-gradient(var(--ge-hover), var(--ge-hover)); }
.ge-secondary:active { background-image: linear-gradient(var(--ge-pressed), var(--ge-pressed)); }
`;
