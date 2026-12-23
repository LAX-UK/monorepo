export function isBidSilentSsoEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.SILENT_SSO_ENABLED === "true";
}

export const BID_SILENT_SSO_COOKIE_PREFIX =
  // biome-ignore lint/style/useTemplate: a plain `+` folds to the bare cookie name in the browser bundle when no prefix is set; a template literal does not.
  (process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "") + "bid_sso";

export const BID_SILENT_NOTICE_COOKIE = `${BID_SILENT_SSO_COOKIE_PREFIX}_notice`;

export const BID_SILENT_SSO_SKIP_PREFIXES = [
  "/login",
  "/register",
  "/auth/",
  "/admin",
  "/onboarding",
  "/api/",
];
