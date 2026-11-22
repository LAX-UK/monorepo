"use client";

import { GlobalErrorShell } from "@/components/root-error/global-error-shell.client";
import {
  ROOT_ERROR_COPY,
  type RootErrorProps,
} from "@/components/root-error/root-error-panel.client";
import { staffThemeHtmlAttributes } from "@auction/staff-ui";
import { montserrat, outfit } from "./fonts";
import "./globals.css";

/**
 * Replaces the root layout when it throws, so it brings the app stylesheet and fonts itself (the
 * Bid web pattern: `apps/web` `global-error.tsx` + `GlobalErrorShell`). The theme cookie is read by
 * the root layout, which did not run, so the page follows the device setting.
 */
export default function GlobalError({ error }: RootErrorProps) {
  const { className, ...themeAttributes } = staffThemeHtmlAttributes("system");
  return (
    <html
      lang="en-GB"
      className={[montserrat.variable, outfit.variable, className].filter(Boolean).join(" ")}
      {...themeAttributes}
    >
      <head>
        <title>{ROOT_ERROR_COPY.title}</title>
        <meta name="robots" content="noindex, nofollow" />
      </head>
      <body className="min-h-screen bg-staff-canvas text-staff-fg antialiased">
        <GlobalErrorShell error={error} />
      </body>
    </html>
  );
}
