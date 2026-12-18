/** UK PECR: analytics cookies are set only after an explicit opt-in; the choice lasts 180 days. */
export const ART_CONSENT_COOKIE =
  // biome-ignore lint/style/useTemplate: a plain `+` folds to the bare cookie name in the browser bundle when no prefix is set; a template literal does not.
  (process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "") + "lax_art_consent";
export const ART_CONSENT_MAX_AGE_SEC = 60 * 60 * 24 * 180;
/** Footer link target that reopens the banner so consent can be withdrawn. */
export const ART_COOKIE_SETTINGS_HASH = "#cookie-settings";

export type ArtConsentChoice = "granted" | "denied";

export function parseArtConsent(raw: string | undefined): ArtConsentChoice | null {
  return raw === "granted" || raw === "denied" ? raw : null;
}

/** The stored choice, from a `document.cookie` string. */
export function readArtConsent(cookieHeader: string): ArtConsentChoice | null {
  const prefix = `${ART_CONSENT_COOKIE}=`;
  const entry = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  return parseArtConsent(entry?.slice(prefix.length));
}

export function artConsentCookie(choice: ArtConsentChoice, secure: boolean): string {
  return [
    `${ART_CONSENT_COOKIE}=${choice}`,
    "Path=/",
    `Max-Age=${ART_CONSENT_MAX_AGE_SEC}`,
    "SameSite=Lax",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

/**
 * Consent Mode defaults (everything denied) are set before any tag, then lifted for analytics
 * only: this snippet is rendered solely after the visitor has accepted analytics cookies.
 * `measurementId` is validated as `G-[A-Z0-9]+` by the env schema before it reaches here.
 */
export function buildGtagInitSnippet(measurementId: string): string {
  const denied = {
    analytics_storage: "denied",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  };
  return [
    "window.dataLayer=window.dataLayer||[];",
    "function gtag(){dataLayer.push(arguments);}",
    `gtag('consent','default',${JSON.stringify(denied)});`,
    "gtag('js',new Date());",
    "gtag('consent','update',{analytics_storage:'granted'});",
    `gtag('config',${JSON.stringify(measurementId)});`,
  ].join("");
}
