import "server-only";

/** The issuer origin the continue link points at (the Bid BFF's own issuer setting). */
export function auctionsSignInIssuer(): string {
  const issuer = (process.env.OIDC_ISSUER_URL ?? process.env.NEXT_PUBLIC_AUTH_URL)?.trim();
  if (!issuer) throw new Error("OIDC_ISSUER_URL is required for LAX Auctions sign-in");
  return issuer.replace(/\/+$/, "");
}
