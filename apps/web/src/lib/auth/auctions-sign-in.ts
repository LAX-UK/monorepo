import type { SessionUser } from "@/lib/data/contracts";
import { type AuctionsSignInProfile, resolveAuctionsSignInIdentity } from "@auction/validators";

/** Bid page the issuer sends LAX Auctions sign-in to. */
export const AUCTIONS_SIGN_IN_PATH = "/auctions-sign-in";

/** The issuer route that finishes the sign-in. It re-checks every value. */
const AUTHORISE_PATH = "/account/authorise/";

const MAX_PARAM_LENGTH = 2048;

/** Values LAX Auctions sent with its sign-in request, passed back unchanged. */
export type AuctionsSignInParams = {
  tenantId: string;
  redirectUrl: string;
  returnUrl: string;
};

/** Why the issuer sent the person here; the page acts on it instead of re-deciding. */
export type AuctionsSignInReason =
  | "details"
  | "email_unverified"
  | "email_unusable"
  | "unavailable";

const REASONS = new Set<string>(["details", "email_unverified", "email_unusable", "unavailable"]);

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

export function readAuctionsSignInReason(
  search: Record<string, string | string[] | undefined>,
): AuctionsSignInReason | null {
  const value = search.reason;
  return typeof value === "string" && REASONS.has(value) ? (value as AuctionsSignInReason) : null;
}

/** Same-site path for `/login?next=` so sign-in comes back here (without the reason). */
export function auctionsSignInPath(params: AuctionsSignInParams): string {
  return `${AUCTIONS_SIGN_IN_PATH}?${new URLSearchParams(params).toString()}`;
}

/** Fixed issuer URL; only the query varies, so this page can't send anyone elsewhere. */
export function auctionsAuthoriseUrl(issuer: string, params: AuctionsSignInParams): string {
  return `${issuer.replace(/\/+$/, "")}${AUTHORISE_PATH}?${new URLSearchParams(params).toString()}`;
}

/** What the page does next. Pure, so each branch is testable without rendering. */
export type AuctionsSignInView =
  | { kind: "continue" }
  | { kind: "confirm_email" }
  | { kind: "details" }
  | { kind: "email_unusable" }
  | { kind: "unavailable" };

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

/**
 * The issuer's reason wins: it read Identity's own record, which this page only sees projected.
 * Without one, the page checks the profile with the same rule Bid answers the issuer with.
 */
export function decideAuctionsSignInView(
  user: SessionUser,
  reason: AuctionsSignInReason | null,
): AuctionsSignInView {
  if (user.deletionRequestedAt || reason === "unavailable") return { kind: "unavailable" };
  if (reason === "email_unverified") return { kind: "confirm_email" };
  if (reason === "email_unusable") return { kind: "email_unusable" };
  if (reason === "details") return { kind: "details" };
  const resolved = resolveAuctionsSignInIdentity(auctionsSignInProfile(user));
  if (resolved.ok) return { kind: "continue" };
  return resolved.emailUnusable ? { kind: "email_unusable" } : { kind: "details" };
}

/** Prefill: stored first and last name, else a split of the display name. */
export function suggestedNames(user: {
  name?: string;
  firstName?: string;
  lastName?: string;
}): { firstName: string; lastName: string } {
  if (user.firstName || user.lastName) {
    return { firstName: user.firstName ?? "", lastName: user.lastName ?? "" };
  }
  const parts = (user.name ?? "").trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? "", lastName: parts.slice(1).join(" ") };
}
