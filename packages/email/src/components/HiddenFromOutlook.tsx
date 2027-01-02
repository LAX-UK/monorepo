import { type ReactNode, createElement } from "react";

const MARKER = "lx-not-outlook";

/**
 * Keeps its children out of Outlook for Windows, which ignores `display: none` on images. React
 * has no way to write a conditional comment, so this marks the place and `writeOutlookConditionals`
 * turns the marks into comments once the email is rendered.
 */
export function HiddenFromOutlook({ children }: { children: ReactNode }) {
  return createElement(MARKER, null, children);
}

export function writeOutlookConditionals(html: string): string {
  return html
    .replaceAll(`<${MARKER}>`, "<!--[if !mso]><!-->")
    .replaceAll(`</${MARKER}>`, "<!--<![endif]-->");
}
