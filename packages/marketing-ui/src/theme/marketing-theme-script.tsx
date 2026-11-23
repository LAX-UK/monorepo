import { LAX_THEME_INIT_SNIPPET } from "./lax-theme.js";

/** The theme bootstrap for a root layout's `<head>`, so `html.dark` is set before the first paint. */
export function MarketingThemeScript() {
  return (
    <script
      // biome-ignore lint/security/noDangerouslySetInnerHtml: trusted static theme bootstrap, no user input
      dangerouslySetInnerHTML={{ __html: LAX_THEME_INIT_SNIPPET }}
    />
  );
}
