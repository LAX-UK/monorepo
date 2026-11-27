import { z } from "zod";
import { INTERNAL_IDENTITY_ROUTE_PREFIX } from "./deletion-eligibility.js";

/**
 * LAX Auctions (the auction platform's white-label site) signs people in with their LAX
 * account. Identity signs the token; Bid owns the bidder details it carries (name, mobile,
 * suspension), so Identity asks Bid for them over the machine-authenticated boundary.
 */

/** The route Bid serves under `/internal/identity`, with `:subjectId` as the parameter. */
export const AUCTIONS_BIDDER_PROFILE_SUBROUTE = "/subjects/:subjectId/auctions-bidder-profile";

/** The full path Identity calls on Bid for one person. */
export function auctionsBidderProfilePath(subjectId: string): string {
  return `${INTERNAL_IDENTITY_ROUTE_PREFIX}${AUCTIONS_BIDDER_PROFILE_SUBROUTE.replace(
    ":subjectId",
    encodeURIComponent(subjectId),
  )}`;
}

/** Longest name or phone the auction platform accepts. */
export const AUCTIONS_PLATFORM_TEXT_MAX = 50;
const PLATFORM_TEXT_MAX = AUCTIONS_PLATFORM_TEXT_MAX;

/** A name the platform accepts: 1–50 characters, none of `^ & < > "`. */
const platformName = z
  .string()
  .min(1)
  .max(PLATFORM_TEXT_MAX)
  .regex(/^[^\^&<>"]+$/);

/**
 * Bid's answer. `ready` carries the platform-ready values (already checked by Bid's shared
 * rule); the schema checks them again so Identity never signs a value the platform refuses.
 */
export const auctionsBidderProfileSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    givenName: platformName,
    familyName: platformName,
    phoneNumber: z
      .string()
      .max(PLATFORM_TEXT_MAX)
      .regex(/^\+[0-9() ]+$/),
    phoneNumberVerified: z.boolean(),
    countryCode: z.string().regex(/^[A-Z]{2}$/),
  }),
  /** A name or mobile is missing or not accepted; the person adds it on Bid. */
  z.object({ status: z.literal("details_required") }),
  /** Bid has suspended the person: no token. */
  z.object({ status: z.literal("suspended") }),
]);

export type AuctionsBidderProfile = z.infer<typeof auctionsBidderProfileSchema>;
