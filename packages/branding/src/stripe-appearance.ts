/**
 * Stripe's `appearance.variables` for the lax kit. Stripe takes colour literals, not CSS, so each
 * value is read from the page when it is drawn and these literals (the lax system's own, in
 * `lax-system.css`) stand in on the server and wherever a token cannot be resolved. Its own
 * subpath (`@auction/branding/stripe-appearance`), so no page loads it by accident.
 */
export type StripeScheme = "light" | "dark";

/** The tokens Stripe's variables use, and their literal value in each scheme. */
export const STRIPE_COLOUR_FALLBACKS = {
  light: { ink: "#181a1a", surface: "#ffffff", fg: "#181a1a", danger: "#b42318" },
  dark: { ink: "#ededeb", surface: "#121414", fg: "#ededeb", danger: "#ef6a5e" },
} as const;

export type StripeColourToken = keyof (typeof STRIPE_COLOUR_FALLBACKS)["light"];

/** Reads a `--lax-` token as a colour literal; `fallback` when it cannot (the kit's `readLaxColour`). */
export type ReadColour = (token: string, fallback: string) => string;

export type StripeVariables = {
  colorPrimary: string;
  colorBackground: string;
  colorText: string;
  colorDanger: string;
  borderRadius: string;
};

/** The variables for one scheme; pass `readLaxColour` from `@auction/ui/lax/read-colour` in the browser. */
export function stripeVariables(scheme: StripeScheme, read?: ReadColour): StripeVariables {
  const fallback = STRIPE_COLOUR_FALLBACKS[scheme];
  const colour = (token: string, key: StripeColourToken) =>
    read?.(token, fallback[key]) ?? fallback[key];
  return {
    colorPrimary: colour("ink", "ink"),
    colorBackground: colour("surface", "surface"),
    colorText: colour("fg", "fg"),
    colorDanger: colour("danger", "danger"),
    borderRadius: "8px",
  };
}
