import type { SessionUser } from "@/lib/data/contracts";
import {
  AUCTIONS_SIGN_IN_AUTHORISE_PATH,
  AUCTIONS_SIGN_IN_BID_PATH,
  type AuctionsSignInReason,
  parseAuctionsSignInReason,
} from "@auction/identity-contracts/auctions-sign-in";
import { type AuctionsSignInProfile, resolveAuctionsSignInIdentity } from "@auction/validators";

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

export function readAuctionsSignInReason(
  search: Record<string, string | string[] | undefined>,
): AuctionsSignInReason | null {
  return parseAuctionsSignInReason(search.reason);
}

/** This page without the reason, for `next` after a sign-in (the issuer decides again). */
export function auctionsSignInPath(params: AuctionsSignInParams): string {
  return `${AUCTIONS_SIGN_IN_BID_PATH}?${new URLSearchParams(params).toString()}`;
}

/**
 * A fresh issuer sign-in (`prompt=login`), returning here. Used when the issuer has no sign-in
 * for this browser or needs two-step verification: the Bid session alone can't fix either, so
 * going straight back to authorise would loop.
 */
export function freshIssuerSignInPath(params: AuctionsSignInParams): string {
  return `/api/auth/login?${new URLSearchParams({
    next: auctionsSignInPath(params),
    switch: "1",
  }).toString()}`;
}

/** Fixed issuer URL; only the query varies, so this page can't send anyone elsewhere. */
export function auctionsAuthoriseUrl(issuer: string, params: AuctionsSignInParams): string {
  return `${issuer.replace(/\/+$/, "")}${AUCTIONS_SIGN_IN_AUTHORISE_PATH}?${new URLSearchParams(
    params,
  ).toString()}`;
}

/** What the page does next. Pure, so each branch is testable without rendering. */
export type AuctionsSignInView =
  | { kind: "continue" }
  | { kind: "fresh_sign_in" }
  | { kind: "confirm_email" }
  | { kind: "details" }
  | { kind: "email_unusable" }
  | { kind: "staff" }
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

/** The issuer's reason, mapped to what the page does. Every reason is listed here. */
const VIEW_FOR_REASON: Readonly<Record<AuctionsSignInReason, AuctionsSignInView>> = {
  sign_in: { kind: "fresh_sign_in" },
  two_step: { kind: "fresh_sign_in" },
  details: { kind: "details" },
  email_unverified: { kind: "confirm_email" },
  email_unusable: { kind: "email_unusable" },
  staff: { kind: "staff" },
  unavailable: { kind: "unavailable" },
};

/**
 * The issuer's reason wins: it read Identity's own record and session, which this page only sees
 * projected. Without one (a link straight to this page), the page checks the profile with the
 * same rule Bid answers the issuer with, and continues only when it is complete.
 */
export function decideAuctionsSignInView(
  user: SessionUser,
  reason: AuctionsSignInReason | null,
): AuctionsSignInView {
  if (reason) return VIEW_FOR_REASON[reason];
  if (user.deletionRequestedAt) return { kind: "unavailable" };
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
