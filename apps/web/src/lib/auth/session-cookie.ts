import { cookieName } from "@auction/identity-contracts/cookie-names";

/** True when the request carries the opaque Bid BFF session cookie. */
export function hasAuthSessionCookie(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  const plain = cookieName("lax-bid-session");
  const hostOnly = cookieName("__Host-lax-bid-session");
  return cookieHeader.split(";").some((part) => {
    const name = part.trim().split("=", 1)[0];
    return (name === plain || name === hostOnly) && part.includes("=");
  });
}
