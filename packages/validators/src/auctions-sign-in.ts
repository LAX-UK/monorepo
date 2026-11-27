import {
  AUCTIONS_PLATFORM_FORBIDDEN_NAME_CHARACTERS,
  AUCTIONS_PLATFORM_TEXT_MAX,
  isAuctionsPlatformEmail,
  isAuctionsPlatformName,
  isAuctionsPlatformPhone,
} from "@auction/identity-contracts/auctions-sign-in";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { z } from "zod";
import { phoneInputSchema } from "./mobile.js";
import { isValidCountryCode } from "./phone/countries.js";
import { normalizePhoneInput } from "./phone/normalize.js";

/**
 * Bid's rules for the details LAX shares when a person signs in to LAX Auctions (the auction
 * platform's white-label site). The platform's limits and patterns come from
 * `@auction/identity-contracts`, the one source Identity also checks Bid's answer against.
 */

function auctionsNameSchema(label: string) {
  return z
    .string()
    .trim()
    .min(1, `Enter your ${label.toLowerCase()}`)
    .max(
      AUCTIONS_PLATFORM_TEXT_MAX,
      `${label} must be ${AUCTIONS_PLATFORM_TEXT_MAX} characters or fewer`,
    )
    .refine((value) => !AUCTIONS_PLATFORM_FORBIDDEN_NAME_CHARACTERS.test(value), {
      message: `${label} can't include ^ & < > or "`,
    });
}

/** "Complete your details" form: first name, last name and a mobile number with its country. */
export const auctionsSignInDetailsSchema = z
  .object({
    firstName: auctionsNameSchema("First name"),
    lastName: auctionsNameSchema("Last name"),
    phone: phoneInputSchema,
  })
  .superRefine((data, ctx) => {
    if (!data.phone.number.trim()) {
      ctx.addIssue({
        code: "custom",
        message: "Enter your mobile number",
        path: ["phone", "number"],
      });
      return;
    }
    const r = normalizePhoneInput(data.phone);
    if (!r.ok) {
      ctx.addIssue({ code: "custom", message: r.message, path: ["phone", "number"] });
    }
  })
  .transform((data) => {
    const r = normalizePhoneInput(data.phone);
    return {
      firstName: data.firstName,
      lastName: data.lastName,
      mobile: r.ok ? r.value.e164 : "",
      mobileCountry: r.ok ? (r.value.country as string) : "",
    };
  });

export type AuctionsSignInDetailsInput = z.input<typeof auctionsSignInDetailsSchema>;
export type AuctionsSignInDetails = z.output<typeof auctionsSignInDetailsSchema>;

/** The bidder fields Bid holds (no email: that is Identity's to judge). */
export type AuctionsBidderFields = {
  firstName: string | null | undefined;
  lastName: string | null | undefined;
  mobile: string | null | undefined;
  mobileCountry: string | null | undefined;
  phoneNumber: string | null | undefined;
  phoneNumberVerified: boolean | undefined;
};

/** Everything the Bid page sees (GET /users/me). */
export type AuctionsSignInProfile = AuctionsBidderFields & {
  email: string;
  emailVerified: boolean;
};

/** A detail the person can add on the "complete your details" page. */
export type AuctionsSignInMissingDetail = "firstName" | "lastName" | "phone";

/** The bidder details in the form the platform accepts. */
export type AuctionsBidderDetails = {
  givenName: string;
  familyName: string;
  phoneNumber: string;
  phoneNumberVerified: boolean;
  countryCode: string;
};

export type AuctionsBidderDetailsResult =
  | { ok: true; details: AuctionsBidderDetails }
  | { ok: false; missing: AuctionsSignInMissingDetail[] };

function resolvePhone(
  fields: Pick<
    AuctionsBidderFields,
    "mobile" | "mobileCountry" | "phoneNumber" | "phoneNumberVerified"
  >,
): { phoneNumber: string; countryCode: string; verified: boolean } | null {
  const candidate = fields.mobile?.trim() || fields.phoneNumber?.trim();
  if (!candidate || !isAuctionsPlatformPhone(candidate)) return null;
  const storedCountry = fields.mobileCountry?.trim().toUpperCase();
  const countryCode =
    storedCountry && isValidCountryCode(storedCountry)
      ? storedCountry
      : parsePhoneNumberFromString(candidate)?.country;
  if (!countryCode) return null;
  const verified = fields.phoneNumberVerified === true && fields.phoneNumber?.trim() === candidate;
  return { phoneNumber: candidate, countryCode, verified };
}

/** Name and phone only: what Bid owns and the "complete your details" page can fix. */
export function resolveAuctionsBidderDetails(
  fields: AuctionsBidderFields,
): AuctionsBidderDetailsResult {
  const missing: AuctionsSignInMissingDetail[] = [];
  if (!isAuctionsPlatformName(fields.firstName)) missing.push("firstName");
  if (!isAuctionsPlatformName(fields.lastName)) missing.push("lastName");
  const phone = resolvePhone(fields);
  if (!phone) missing.push("phone");
  if (missing.length > 0 || !phone) return { ok: false, missing };
  return {
    ok: true,
    details: {
      givenName: (fields.firstName as string).trim(),
      familyName: (fields.lastName as string).trim(),
      phoneNumber: phone.phoneNumber,
      phoneNumberVerified: phone.verified,
      countryCode: phone.countryCode,
    },
  };
}

export type AuctionsSignInIdentityResult =
  | {
      ok: true;
      identity: AuctionsBidderDetails & { email: string; emailVerified: boolean };
    }
  | {
      ok: false;
      /** Details the person can add themselves. */
      missing: AuctionsSignInMissingDetail[];
      /** Set when the email itself can't be sent; the form can't fix it. */
      emailUnusable: boolean;
    };

/** The page's whole check: Bid's details plus the email's length (Identity decides the rest). */
export function resolveAuctionsSignInIdentity(
  profile: AuctionsSignInProfile,
): AuctionsSignInIdentityResult {
  const email = profile.email.trim();
  const emailUnusable = !isAuctionsPlatformEmail(email);
  const details = resolveAuctionsBidderDetails(profile);
  if (emailUnusable || !details.ok) {
    return { ok: false, missing: details.ok ? [] : details.missing, emailUnusable };
  }
  return {
    ok: true,
    identity: { email, emailVerified: profile.emailVerified, ...details.details },
  };
}
