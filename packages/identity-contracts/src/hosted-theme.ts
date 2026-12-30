/**
 * The theme a person chose on the product they came from, passed to hosted sign-in so the page
 * opens in it. A product adds `theme` to its authorize request. Only "light" and "dark" are
 * honoured; any other value is dropped, never kept or echoed. It changes the page's colours only.
 */
export const HOSTED_THEME_PARAM = "theme";

export const HOSTED_THEMES = ["light", "dark"] as const;

export type HostedThemeHint = (typeof HOSTED_THEMES)[number];

export function parseHostedThemeHint(value: unknown): HostedThemeHint | null {
  return value === "light" || value === "dark" ? value : null;
}
