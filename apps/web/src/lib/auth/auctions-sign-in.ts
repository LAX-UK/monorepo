import { apiBaseUrl } from "@/lib/auth/api-base";
import type { SessionUser } from "@/lib/data/contracts";
import { ATG_SSO_AUTHORISE_PATH, type AuctionsSignInProfile } from "@auction/validators";

/** Web page LAX Auctions sign-in returns to after LAX sign-in, or to collect missing details. */
export const AUCTIONS_SIGN_IN_PATH = "/auctions-sign-in";

const MAX_PARAM_LENGTH = 2048;

/** Values LAX Auctions sent with its sign-in request, passed back unchanged. */
export type AuctionsSignInParams = {
  tenantId: string;
  redirectUrl: string;
  returnUrl: string;
};

function readParam(value: string | string[] | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_PARAM_LENGTH ? trimmed : null;
}

export function readAuctionsSignInParams(
  search: Record<string, string | string[] | undefined>,
): AuctionsSignInParams | null {
  const tenantId = readParam(search.tenantId);
  const redirectUrl = readParam(search.redirectUrl);
  const returnUrl = readParam(search.returnUrl);
  if (!tenantId || !redirectUrl || !returnUrl) return null;
  return { tenantId, redirectUrl, returnUrl };
}

function query(params: AuctionsSignInParams): string {
  return new URLSearchParams({
    tenantId: params.tenantId,
    redirectUrl: params.redirectUrl,
    returnUrl: params.returnUrl,
  }).toString();
}

/** Same-site path for `/login?next=` so sign-in comes back here. */
export function auctionsSignInPath(params: AuctionsSignInParams): string {
  return `${AUCTIONS_SIGN_IN_PATH}?${query(params)}`;
}

/** Origin of the auth service, without a trailing slash. */
export function authServiceBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_AUTH_URL?.replace(/\/$/, "") ?? apiBaseUrl()).replace(/\/$/, "");
}

/** Fixed auth-service URL; only the query varies, so this page can't redirect anywhere else. */
export function auctionsAuthoriseUrl(params: AuctionsSignInParams): string {
  return `${authServiceBaseUrl()}${ATG_SSO_AUTHORISE_PATH}?${query(params)}`;
}

/** LAX Auctions bidding is for personal client accounts; staff accounts are refused. */
export function canSignInToAuctions(user: Pick<SessionUser, "role" | "staffRole">): boolean {
  return user.role === "client" && !user.staffRole;
}

export function auctionsSignInProfile(user: SessionUser): AuctionsSignInProfile {
  return {
    email: user.email,
    emailVerified: user.emailVerified === true,
    firstName: user.firstName,
    lastName: user.lastName,
    mobile: user.mobile,
    mobileCountry: user.mobileCountry,
    phoneNumber: user.phoneNumber,
    phoneNumberVerified: user.phoneNumberVerified,
  };
}

/** Prefill: stored first/last name, else a split of the display name. */
export function suggestedNames(user: SessionUser): { firstName: string; lastName: string } {
  if (user.firstName || user.lastName) {
    return { firstName: user.firstName ?? "", lastName: user.lastName ?? "" };
  }
  const parts = (user.name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { firstName: parts[0] ?? "", lastName: "" };
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}
