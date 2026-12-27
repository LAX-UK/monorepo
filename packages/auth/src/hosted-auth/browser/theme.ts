/**
 * Light and dark for the hosted pages, as lax account does it: a saved choice wins, otherwise the
 * system setting decides. The choice is kept per origin (no theme preference is shared across
 * lax origins), under the key Account uses so the two behave alike.
 */
export const HOSTED_THEME_STORAGE_KEY = "lax-account-theme";

/**
 * The theme the visitor chose on the product they came from, passed on the sign-in address as
 * `?theme=`. It is kept for the tab (session storage) so every later sign-in step opens in it.
 */
export const HOSTED_THEME_QUERY = "theme";
export const HOSTED_THEME_HINT_STORAGE_KEY = "lax-hosted-theme-hint";
/** The shared LAX theme name (cookie and storage), read when this browser already has one. */
export const SHARED_THEME_KEY = "lax_theme";

export type HostedTheme = "light" | "dark";

/** Only "light" or "dark" count; any other value is ignored. */
export function parseThemeValue(value: string | null | undefined): HostedTheme | null {
  return value === "light" || value === "dark" ? value : null;
}

export function themeHintFromSearch(search: string): HostedTheme | null {
  return parseThemeValue(new URLSearchParams(search).get(HOSTED_THEME_QUERY));
}

export function cookieValue(cookies: string, name: string): string | null {
  for (const part of cookies.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq > 0 && trimmed.slice(0, eq) === name) {
      try {
        return decodeURIComponent(trimmed.slice(eq + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * The first theme that is set wins: the product's hint, this page's own saved choice, the shared
 * LAX choice, then the system setting.
 */
export function chooseHostedTheme(input: {
  hint: string | null;
  saved: string | null;
  shared: string | null;
  systemPrefersDark: boolean;
}): HostedTheme {
  return (
    parseThemeValue(input.hint) ??
    parseThemeValue(input.saved) ??
    parseThemeValue(input.shared) ??
    (input.systemPrefersDark ? "dark" : "light")
  );
}

export function resolveHostedTheme(saved: string | null, systemPrefersDark: boolean): HostedTheme {
  return chooseHostedTheme({ hint: null, saved, shared: null, systemPrefersDark });
}

export function otherTheme(theme: HostedTheme): HostedTheme {
  return theme === "dark" ? "light" : "dark";
}

/** What the toggle says it will do, and whether it is "on" (dark). */
export function themeToggleState(
  theme: HostedTheme,
  labels: { toDark: string; toLight: string },
): { label: string; pressed: "true" | "false" } {
  return theme === "dark"
    ? { label: labels.toLight, pressed: "true" }
    : { label: labels.toDark, pressed: "false" };
}
