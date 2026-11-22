"use client";

import {
  RootErrorPanel,
  type RootErrorProps,
} from "@/components/root-error/root-error-panel.client";
import { staffThemeHtmlAttributes } from "@auction/staff-ui";
import { montserrat, outfit } from "./fonts";
import "./globals.css";

/**
 * Replaces the root layout when it throws, so it brings its own stylesheet and fonts. The theme
 * cookie is read by the root layout, which did not run, so the page follows the device setting.
 */
export default function GlobalError(props: RootErrorProps) {
  const { className, ...themeAttributes } = staffThemeHtmlAttributes("system");
  return (
    <html
      lang="en-GB"
      className={[montserrat.variable, outfit.variable, className].filter(Boolean).join(" ")}
      {...themeAttributes}
    >
      <head>
        <title>LAX Admin could not load</title>
        <meta name="robots" content="noindex, nofollow" />
      </head>
      <body className="min-h-screen bg-staff-canvas text-staff-fg antialiased">
        <RootErrorPanel {...props} />
      </body>
    </html>
  );
}
