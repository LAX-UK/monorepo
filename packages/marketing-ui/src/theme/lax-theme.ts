/**
 * The one LAX theme preference, shared by every client product (UX audit TCM-26). The choice is
 * stored twice under one name, `lax_theme`: a cookie, so the server can render the chosen theme,
 * and local storage, which survives a cleared cookie. It is read in one order everywhere: the
 * cookie, then storage, then the operating system.
 *
 * Kept free of React and `@auction/ui` so the init snippet and the toggle stay tiny.
 */

export type LaxThemePreference = "light" | "dark";

/** The cookie and the storage key. */
// biome-ignore lint/style/useTemplate: a plain `+` folds to the bare cookie name in the browser bundle when no prefix is set; a template literal does not.
export const LAX_THEME_COOKIE = (process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "") + "lax_theme";
export const LAX_THEME_STORAGE_KEY = "lax_theme";
/**
 * The storage key Shop and lax.art used before the shared module. Read, never written, so a
 * visitor's earlier choice survives the move.
 */
export const LAX_THEME_LEGACY_STORAGE_KEY = "theme";
export const LAX_THEME_COOKIE_MAX_AGE_SEC = 60 * 60 * 24 * 365;
export const LAX_THEME_MEDIA_QUERY = "(prefers-color-scheme: dark)";

export function parseLaxTheme(raw: string | null | undefined): LaxThemePreference | null {
  return raw === "light" || raw === "dark" ? raw : null;
}

/** Dark when chosen, light when chosen, the operating system's choice otherwise. */
export function laxThemeIsDark(
  preference: LaxThemePreference | null,
  prefersDark: boolean,
): boolean {
  if (preference === "dark") return true;
  if (preference === "light") return false;
  return prefersDark;
}

export function toggleLaxTheme(isDark: boolean): LaxThemePreference {
  return isDark ? "light" : "dark";
}

function cookieValue(cookies: string, name: string): string | null {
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

function storedValue(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The visitor's stored choice in the browser: the cookie, then storage. `null` follows the OS. */
export function readLaxTheme(): LaxThemePreference | null {
  if (typeof document === "undefined") return null;
  return (
    parseLaxTheme(cookieValue(document.cookie, LAX_THEME_COOKIE)) ??
    parseLaxTheme(storedValue(LAX_THEME_STORAGE_KEY)) ??
    parseLaxTheme(storedValue(LAX_THEME_LEGACY_STORAGE_KEY))
  );
}

/** Whether the page should be dark now, by the one reading order. */
export function laxThemeIsDarkInBrowser(): boolean {
  if (typeof window === "undefined") return false;
  return laxThemeIsDark(readLaxTheme(), window.matchMedia(LAX_THEME_MEDIA_QUERY).matches);
}

/** Sets `<html class="dark">` and stores the choice for the next visit, in cookie and storage. */
export function applyLaxTheme(mode: LaxThemePreference): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", mode === "dark");
  document.cookie = `${LAX_THEME_COOKIE}=${mode};path=/;max-age=${LAX_THEME_COOKIE_MAX_AGE_SEC};SameSite=Lax`;
  try {
    localStorage.setItem(LAX_THEME_STORAGE_KEY, mode);
  } catch {
    /* private mode or full storage: the cookie still holds the choice */
  }
}

/**
 * Inline script for `<head>`: sets `html.dark` before the first paint, in the same order as
 * `readLaxTheme()` (cookie, storage, legacy storage, operating system).
 */
export const LAX_THEME_INIT_SNIPPET = `(function(){try{var d=document.documentElement;function v(x){return x==="dark"||x==="light"?x:null}function c(n){var a=document.cookie.split(";");for(var i=0;i<a.length;i++){var p=a[i].trim(),e=p.indexOf("=");if(e>0&&p.slice(0,e)===n){try{return decodeURIComponent(p.slice(e+1))}catch(_){return null}}}return null}function s(k){try{return localStorage.getItem(k)}catch(_){return null}}var m=v(c(${JSON.stringify(LAX_THEME_COOKIE)}))||v(s(${JSON.stringify(LAX_THEME_STORAGE_KEY)}))||v(s(${JSON.stringify(LAX_THEME_LEGACY_STORAGE_KEY)}));d.classList.toggle("dark",m==="dark"||(m!=="light"&&window.matchMedia(${JSON.stringify(LAX_THEME_MEDIA_QUERY)}).matches))}catch(e){}})();`;
