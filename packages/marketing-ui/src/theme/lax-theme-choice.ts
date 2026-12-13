import {
  LAX_THEME_COOKIE,
  LAX_THEME_LEGACY_STORAGE_KEY,
  LAX_THEME_MEDIA_QUERY,
  LAX_THEME_STORAGE_KEY,
  type LaxThemePreference,
  applyLaxTheme,
  readLaxTheme,
} from "./lax-theme.js";

/** What the three-way switch offers: a stored choice, or "system" (nothing stored). */
export type LaxThemeChoice = LaxThemePreference | "system";

export const LAX_THEME_CHOICES: readonly LaxThemeChoice[] = ["light", "dark", "system"];

export const LAX_THEME_CHOICE_LABELS: Record<LaxThemeChoice, string> = {
  light: "Light",
  dark: "Dark",
  system: "Match device",
};

/** The choice in effect: the stored one, else "system". */
export function readLaxThemeChoice(): LaxThemeChoice {
  return readLaxTheme() ?? "system";
}

/** Light and dark are stored as chosen; system forgets any choice and follows the device. */
export function applyLaxThemeChoice(choice: LaxThemeChoice): void {
  if (typeof document === "undefined") return;
  if (choice !== "system") {
    applyLaxTheme(choice);
    return;
  }
  document.cookie = `${LAX_THEME_COOKIE}=;path=/;max-age=0;SameSite=Lax`;
  try {
    localStorage.removeItem(LAX_THEME_STORAGE_KEY);
    localStorage.removeItem(LAX_THEME_LEGACY_STORAGE_KEY);
  } catch {
    /* private mode: the cookie is already cleared */
  }
  document.documentElement.classList.toggle(
    "dark",
    window.matchMedia(LAX_THEME_MEDIA_QUERY).matches,
  );
}

/** The next choice for an arrow key, wrapping at both ends. */
export function stepLaxThemeChoice(current: LaxThemeChoice, step: 1 | -1): LaxThemeChoice {
  const at = LAX_THEME_CHOICES.indexOf(current);
  const size = LAX_THEME_CHOICES.length;
  return LAX_THEME_CHOICES[(at + step + size) % size] ?? current;
}
