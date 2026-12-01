/**
 * Brand Identity v1.0 literals for issuer-hosted credential chrome.
 *
 * Identity extractability forbids importing `@auction/branding` from this
 * package. Keep hex, type, and company name in lockstep with
 * `packages/branding` — `packages/branding/tests/tokens.test.ts` reads this
 * file and fails the branding suite on drift.
 */
export const HOSTED_AUTH_TOKENS = {
  obsidian: "#000000",
  /** LAX Account teal: the accent of every hosted page (PRODUCT_ACCENTS.account in @auction/branding). */
  accent: "#0f766e",
  accentOnDark: "#2dd4bf",
  /**
   * The primary button on dark: a calmer teal than the bright accent, as on LAX Account
   * (`--color-cta-bg` in apps/account). Obsidian text on it is 8.4:1; it stands 7.4:1 off the page.
   */
  ctaOnDark: "#14b8a6",
  /**
   * LAX Bid's navy and its dark-surface value (PRODUCT_ACCENTS.bid and PRODUCT_ACCENTS_ON_DARK.bid),
   * used only to set Bid's name in the one-account note. Nothing else on these pages is navy.
   */
  productBid: "#091f5b",
  productBidOnDark: "#a5b7e9",
  /** LAX Shop's aubergine and its dark-surface value (PRODUCT_ACCENTS.shop), for Shop's name only. */
  productShop: "#5a2a5c",
  productShopOnDark: "#d6a8d4",
  white: "#ffffff",
  lightCream: "#f2f1df",
  /** Brand ink (`--brand-ink`): links, which stay neutral and underlined. */
  ink: "#191919",
  /**
   * Text, muted text and status colours: the LAX system's role tokens (`--lax-fg`, `--lax-muted`,
   * `--lax-danger`, `--lax-danger-fg`, `--lax-success-fg` in lax-system.css), as LAX Account
   * aliases them. `packages/branding/tests/hosted-auth-palette.test.ts` keeps them equal.
   */
  text: "#181a1a",
  textSecondary: "#5b5e5e",
  pageBg: "#ffffff",
  surface: "#ffffff",
  border: "#e6e8eb",
  red: "#e83030",
  errorOnLight: "#b42318",
  successOnLight: "#1b6b2f",
  /** On dark, error is the danger text tone, readable on the dark surfaces and error tints. */
  errorOnDark: "#f6a49c",
  successOnDark: "#86d59a",
  /**
   * Form-control edges, LAX Account's `--color-control-border`: 3.45:1 on white and 3.6:1 on the
   * dark surface, so fields and the divider clear WCAG 1.4.11.
   */
  inputBorder: "#8a8a8a",
  darkInputBorder: "#73736f",
  /** Behind the painting while it loads (Account's `--color-surface-container`). */
  surfaceContainer: "#eeeeee",
  darkSurfaceContainer: "#333534",
  darkPageBg: "#121414",
  darkSurface: "#1a1c1c",
  darkText: "#ededeb",
  darkTextSecondary: "#a4a7a7",
  darkBorder: "#333534",
  /**
   * Disabled controls (`--lax-disabled-fg`, `--lax-sunken` as `--lax-disabled-bg`, `--lax-line` as
   * `--lax-disabled-border` in lax-system.css): a quiet fill, hairline edge and muted label.
   */
  disabledFg: "#7f8282",
  darkDisabledFg: "#7a7d7d",
  disabledBg: "#f3f3f2",
  darkDisabledBg: "#141616",
  disabledBorder: "#e5e5e3",
  darkDisabledBorder: "#2b2e2e",
  companyName: "London Art Exchange",
  /** Titles only. */
  fontHeading: '"Montserrat", "Outfit", Helvetica, Arial, "Helvetica Neue", sans-serif',
  /** Interface and body text. */
  fontBody: '"Outfit", "Montserrat", Helvetica, Arial, "Helvetica Neue", sans-serif',
  fontSupporting: '"Outfit", "Montserrat", Helvetica, Arial, sans-serif',
} as const;
