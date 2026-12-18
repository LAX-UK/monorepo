/** Cookie the shell writes so the server renders the sidebar at its last width (no shift). */
export const STAFF_NAV_COOKIE =
  // biome-ignore lint/style/useTemplate: a plain `+` folds to the bare cookie name in the browser bundle when no prefix is set; a template literal does not.
  (process.env.NEXT_PUBLIC_COOKIE_NAME_PREFIX ?? "") + "lax_staff_nav";
