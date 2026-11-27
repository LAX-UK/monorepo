import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { z } from "zod";
import { phoneInputSchema } from "./mobile.js";
import { isValidCountryCode } from "./phone/countries.js";
import { normalizePhoneInput } from "./phone/normalize.js";

/**
 * Rules for the details LAX shares when a person signs in to LAX Auctions (the auction
 * platform's white-label site) with their LAX account. The auth service, the API and the
 * "complete your details" page all read these rules, so a value the page accepts is always
 * a value the auth service can send.
 */

/** Longest name, email or phone value the auction platform accepts. */
export const AUCTIONS_SIGN_IN_TEXT_MAX = 50;

/** Characters the auction platform rejects in names. */
const FORBIDDEN_NAME_CHARACTERS = /[\^&<>"]/;

/** Phone shape the auction platform accepts: a leading plus, then digits, brackets or spaces. */
const AUCTIONS_PHONE_PATTERN = /^\+[0-9() ]+$/;

export function isAuctionsSignInName(value: string | null | undefined): value is string {
  if (value == null) return false;
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= AUCTIONS_SIGN_IN_TEXT_MAX &&
    !FORBIDDEN_NAME_CHARACTERS.test(trimmed)
  );
}

function auctionsNameSchema(label: string) {
  return z
    .string()
    .trim()
    .min(1, `Enter your ${label.toLowerCase()}`)
    .max(
      AUCTIONS_SIGN_IN_TEXT_MAX,
      `${label} must be ${AUCTIONS_SIGN_IN_TEXT_MAX} characters or fewer`,
    )
    .refine((value) => !FORBIDDEN_NAME_CHARACTERS.test(value), {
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

/** Profile fields LAX holds for a person (from the user record or GET /users/me). */
export type AuctionsSignInProfile = {
  email: string;
  emailVerified: boolean;
  firstName: string | null | undefined;
  lastName: string | null | undefined;
  mobile: string | null | undefined;
  mobileCountry: string | null | undefined;
  phoneNumber: string | null | undefined;
  phoneNumberVerified: boolean | undefined;
};

/** The person's details in the form the auction platform accepts. */
export type AuctionsSignInIdentity = {
  email: string;
  emailVerified: boolean;
  givenName: string;
  familyName: string;
  phoneNumber: string;
  phoneNumberVerified: boolean;
  countryCode: string;
};

/** A detail the person can add on the "complete your details" page. */
export type AuctionsSignInMissingDetail = "firstName" | "lastName" | "phone";

export type AuctionsSignInIdentityResult =
  | { ok: true; identity: AuctionsSignInIdentity }
  | {
      ok: false;
      /** Details the person can add themselves. */
      missing: AuctionsSignInMissingDetail[];
      /** Set when the email itself can't be sent; the form can't fix it. */
      emailUnusable: boolean;
    };

function resolvePhone(
  profile: AuctionsSignInProfile,
): { phoneNumber: string; countryCode: string; verified: boolean } | null {
  const candidate = profile.mobile?.trim() || profile.phoneNumber?.trim();
  if (!candidate) return null;
  if (candidate.length > AUCTIONS_SIGN_IN_TEXT_MAX || !AUCTIONS_PHONE_PATTERN.test(candidate)) {
    return null;
  }
  const storedCountry = profile.mobileCountry?.trim().toUpperCase();
  const countryCode =
    storedCountry && isValidCountryCode(storedCountry)
      ? storedCountry
      : parsePhoneNumberFromString(candidate)?.country;
  if (!countryCode) return null;
  const verified =
    profile.phoneNumberVerified === true && profile.phoneNumber?.trim() === candidate;
  return { phoneNumber: candidate, countryCode, verified };
}

/** The bidder details the platform needs, without the email (Identity's to judge). */
export type AuctionsBidderDetails = Omit<AuctionsSignInIdentity, "email" | "emailVerified">;

export type AuctionsBidderDetailsResult =
  | { ok: true; details: AuctionsBidderDetails }
  | { ok: false; missing: AuctionsSignInMissingDetail[] };

/** Name and phone only: what Bid owns and the "complete your details" page can fix. */
export function resolveAuctionsBidderDetails(
  profile: Omit<AuctionsSignInProfile, "email" | "emailVerified">,
): AuctionsBidderDetailsResult {
  const missing: AuctionsSignInMissingDetail[] = [];
  if (!isAuctionsSignInName(profile.firstName)) missing.push("firstName");
  if (!isAuctionsSignInName(profile.lastName)) missing.push("lastName");
  const phone = resolvePhone({ ...profile, email: "", emailVerified: false });
  if (!phone) missing.push("phone");
  if (missing.length > 0 || !phone) return { ok: false, missing };
  return {
    ok: true,
    details: {
      givenName: (profile.firstName as string).trim(),
      familyName: (profile.lastName as string).trim(),
      phoneNumber: phone.phoneNumber,
      phoneNumberVerified: phone.verified,
      countryCode: phone.countryCode,
    },
  };
}

/** True when the platform accepts the email as the sign-in subject. */
export function isAuctionsSignInEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length > 0 && trimmed.length <= AUCTIONS_SIGN_IN_TEXT_MAX;
}

/**
 * Decides whether LAX holds everything the auction platform needs, and returns the values to
 * send. Pure: every caller with the same fields reaches the same answer.
 */
export function resolveAuctionsSignInIdentity(
  profile: AuctionsSignInProfile,
): AuctionsSignInIdentityResult {
  const email = profile.email.trim();
  const emailUnusable = !isAuctionsSignInEmail(email);
  const details = resolveAuctionsBidderDetails(profile);
  if (emailUnusable || !details.ok) {
    return { ok: false, missing: details.ok ? [] : details.missing, emailUnusable };
  }
  return {
    ok: true,
    identity: { email, emailVerified: profile.emailVerified, ...details.details },
  };
}
