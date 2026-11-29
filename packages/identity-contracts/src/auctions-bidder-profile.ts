import { z } from "zod";
import { INTERNAL_IDENTITY_ROUTE_PREFIX } from "./deletion-eligibility.js";

/**
 * LAX Auctions (the auction platform's white-label site) signs people in with their LAX
 * account. Identity signs the token; Bid owns the bidder details it carries (name, mobile,
 * suspension), so Identity asks Bid for them over the machine-authenticated boundary.
 *
 * This module is the one source of truth for the platform's limits, the paths and the reasons
 * Identity hands to Bid's continue page; `@auction/validators` and the Bid page import them.
 */

/** The issuer paths the platform calls, with the trailing slash it sends. */
export const AUCTIONS_SIGN_IN_AUTHORISE_PATH = "/account/authorise/";
export const AUCTIONS_SIGN_IN_LOGOUT_PATH = "/account/logout/";

/** Bid's page that signs a person in, collects missing details, then returns to authorise. */
export const AUCTIONS_SIGN_IN_BID_PATH = "/auctions-sign-in";

/** Bid's page for a sign-out that failed: it offers to try again and a way back. */
export const AUCTIONS_SIGN_OUT_FAILED_BID_PATH = `${AUCTIONS_SIGN_IN_BID_PATH}/sign-out-failed`;

/** Where the platform asks to be sent back to after sign-in, as it sends it. */
export const AUCTIONS_SIGN_IN_CALLBACK_PATH = "/External/Callback";

export type AuctionsSignInFirstLink = {
  /** Origin of the auth service, without a trailing slash. */
  authBaseUrl: string;
  /** The white-label tenant, as the platform names it in its own sign-in request. */
  tenantId: string;
  /** A path on the white-label site, for example `/auctions/9846/laxc10004`. */
  returnPath: string;
};

/**
 * The authorise address with the three values the platform itself sends: the tenant, its
 * callback path, and the page to land on. A signed-in person passes straight through; anyone
 * else signs in first. Identity's authorise parser is tested against this builder.
 */
export function buildAuctionsSignInFirstUrl(link: AuctionsSignInFirstLink): string {
  const query = new URLSearchParams({
    tenantId: link.tenantId,
    redirectUrl: `${AUCTIONS_SIGN_IN_CALLBACK_PATH}?${new URLSearchParams({ tenantId: link.tenantId })}`,
    returnUrl: link.returnPath,
  });
  return `${link.authBaseUrl}${AUCTIONS_SIGN_IN_AUTHORISE_PATH}?${query}`;
}

/**
 * Why Identity sends a person to Bid's continue page instead of on to the platform. The page
 * acts on the reason rather than re-deciding, so the two can never bounce a person between them.
 * `sign_in` and `two_step` both start a fresh issuer sign-in (which runs the two-step gate).
 */
export const AUCTIONS_SIGN_IN_REASONS = [
  "sign_in",
  "two_step",
  "details",
  "email_unverified",
  "email_unusable",
  "staff",
  /** The account is disabled or merged into another. */
  "account_unusable",
  /** The person asked to delete the account and it hasn't finished. */
  "account_deleting",
  /** Bid couldn't be asked for the bidder's details: nothing the person can fix. */
  "service_unavailable",
] as const;

export type AuctionsSignInReason = (typeof AUCTIONS_SIGN_IN_REASONS)[number];

/**
 * Reasons an earlier release sent, and the current reason each one means. Identity and Bid
 * deploy separately, so either side can briefly see the other's older value; remove an alias
 * once no deployed side still sends it.
 */
const LEGACY_REASON_ALIASES: Readonly<Record<string, AuctionsSignInReason>> = {
  unavailable: "account_unusable",
};

export function parseAuctionsSignInReason(value: unknown): AuctionsSignInReason | null {
  if (typeof value !== "string") return null;
  if ((AUCTIONS_SIGN_IN_REASONS as readonly string[]).includes(value)) {
    return value as AuctionsSignInReason;
  }
  return Object.hasOwn(LEGACY_REASON_ALIASES, value)
    ? (LEGACY_REASON_ALIASES[value] ?? null)
    : null;
}

/** Longest name, email or phone the platform accepts. */
export const AUCTIONS_PLATFORM_TEXT_MAX = 50;

/** Characters the platform refuses in names. */
export const AUCTIONS_PLATFORM_FORBIDDEN_NAME_CHARACTERS = /[\^&<>"]/;

/** Phone shape the platform accepts: a leading plus, then digits, brackets or spaces. */
export const AUCTIONS_PLATFORM_PHONE_PATTERN = /^\+[0-9() ]+$/;

export function isAuctionsPlatformName(value: string | null | undefined): value is string {
  if (value == null) return false;
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= AUCTIONS_PLATFORM_TEXT_MAX &&
    !AUCTIONS_PLATFORM_FORBIDDEN_NAME_CHARACTERS.test(trimmed)
  );
}

export function isAuctionsPlatformPhone(value: string): boolean {
  return value.length <= AUCTIONS_PLATFORM_TEXT_MAX && AUCTIONS_PLATFORM_PHONE_PATTERN.test(value);
}

export function isAuctionsPlatformEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length > 0 && trimmed.length <= AUCTIONS_PLATFORM_TEXT_MAX;
}

/** The route Bid serves under `/internal/identity`, with `:subjectId` as the parameter. */
export const AUCTIONS_BIDDER_PROFILE_SUBROUTE = "/subjects/:subjectId/auctions-bidder-profile";

/** The full path Identity calls on Bid for one person. */
export function auctionsBidderProfilePath(subjectId: string): string {
  return `${INTERNAL_IDENTITY_ROUTE_PREFIX}${AUCTIONS_BIDDER_PROFILE_SUBROUTE.replace(
    ":subjectId",
    encodeURIComponent(subjectId),
  )}`;
}

/**
 * Bid's answer. `ready` carries the platform-ready values (decided by Bid with the predicates
 * above); the schema checks them again so Identity never signs a value the platform refuses.
 */
export const auctionsBidderProfileSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    givenName: z.string().refine(isAuctionsPlatformName),
    familyName: z.string().refine(isAuctionsPlatformName),
    phoneNumber: z.string().refine(isAuctionsPlatformPhone),
    phoneNumberVerified: z.boolean(),
    countryCode: z.string().regex(/^[A-Z]{2}$/),
  }),
  /** A name or mobile is missing or not accepted; the person adds it on Bid. */
  z.object({ status: z.literal("details_required") }),
  /** Bid has suspended the person: no token. */
  z.object({ status: z.literal("suspended") }),
]);

export type AuctionsBidderProfile = z.infer<typeof auctionsBidderProfileSchema>;
