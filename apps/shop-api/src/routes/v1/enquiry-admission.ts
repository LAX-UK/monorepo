import { isIP } from "node:net";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { EnquiryRateLimiter } from "../../application/enquiry-rate-limit.js";
import { type EnquirySender, enquirySenderRateKey } from "../../application/enquiry-sender.js";
import { ShopApiError } from "../../errors/shop-api-error.js";
import { requireShopScope } from "../../plugins/shop-auth.js";

/**
 * Browser IP resolved by the commerce BFF from its trusted-proxy chain. It is honoured only on
 * requests authenticated with the shared BFF token: any other caller could otherwise pick its
 * own rate-limit bucket by sending the header.
 */
export const ENQUIRY_CLIENT_IP_HEADER = "x-lax-client-ip";

export type EnquiryContactBody = { name?: string; email?: string; website?: string };

/** The name and email a signed-in account is known by. */
export type EnquiryIdentity = { name: string | null; email: string };

/** Who an account is, so a signed-in sender is never sent under another identity. */
export type EnquiryIdentityDirectory = {
  identityOf(subject: string): Promise<EnquiryIdentity | null>;
};

export const ACCOUNT_NOT_CONFIRMED_MESSAGE =
  "We could not confirm your account. Sign out and send the enquiry as a guest, or try again.";

export type EnquiryAdmission = { kind: "honeypot" } | { kind: "admitted"; sender: EnquirySender };

function trimmedOrNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * A signed-in sender's enquiry carries their account's email and name, whatever the client sent;
 * an account with no name keeps the submitted one. An account that cannot be found is refused, so
 * the client's email is never used.
 */
async function resolveSender(
  request: FastifyRequest,
  body: EnquiryContactBody,
  identities: EnquiryIdentityDirectory,
): Promise<EnquirySender> {
  const auth = request.shopAuth;
  const contactName = trimmedOrNull(body.name);
  const contactEmail = trimmedOrNull(body.email);
  if (auth?.kind === "user") {
    const account = await identities.identityOf(auth.subject);
    const accountEmail = trimmedOrNull(account?.email);
    if (!account || !accountEmail) {
      throw new ShopApiError(
        SHOP_API_ERROR_CODES.ACCOUNT_NOT_CONFIRMED,
        ACCOUNT_NOT_CONFIRMED_MESSAGE,
        403,
      );
    }
    return {
      kind: "account",
      identitySubjectId: auth.subject,
      contactName: trimmedOrNull(account.name) ?? contactName,
      contactEmail: accountEmail.toLowerCase(),
    };
  }
  if (!contactName || !contactEmail) {
    throw new ShopApiError(
      SHOP_API_ERROR_CODES.VALIDATION,
      "Name and email are required to send an enquiry without signing in",
      400,
    );
  }
  return { kind: "guest", contactName, contactEmail };
}

/**
 * Guests arrive through the BFF token, which forwards the browser address in a header. Signed-in
 * requests carry a user token and are limited per account instead: their `request.ip` is the
 * BFF's own address, which would put every signed-in visitor in one bucket.
 */
export function admissionClientIp(request: FastifyRequest): string | null {
  if (request.shopAuth?.kind === "user") return null;
  if (request.shopAuth?.kind === "bff") {
    const raw = request.headers[ENQUIRY_CLIENT_IP_HEADER];
    const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
    if (value && isIP(value) !== 0) return value;
  }
  return request.ip;
}

/**
 * The visitor's own address, or null when it is not known. Unlike {@link admissionClientIp} a
 * storefront request without a valid client-IP header is unknown here, not the BFF's address:
 * that address is infrastructure, and keying a per-visitor cap on it would put every such
 * visitor in one bucket.
 */
export function visitorClientIp(request: FastifyRequest): string | null {
  if (request.shopAuth?.kind === "user") return null;
  if (request.shopAuth?.kind === "bff") {
    const raw = request.headers[ENQUIRY_CLIENT_IP_HEADER];
    const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
    return value && isIP(value) !== 0 ? value : null;
  }
  return request.ip;
}

/**
 * Shared gate for artwork and general enquiries: scope, honeypot, sender and rate limits.
 * A honeypot hit is reported to the caller so the route can answer with a normal success
 * body and store nothing; bots learn nothing from the response.
 *
 * The directory is required: a signed-in sender is always sent under their account's identity,
 * never under details the client posted.
 */
export async function admitEnquiry(
  request: FastifyRequest,
  reply: FastifyReply,
  rateLimiter: EnquiryRateLimiter,
  body: EnquiryContactBody,
  identities: EnquiryIdentityDirectory,
): Promise<EnquiryAdmission> {
  return admit(request, reply, rateLimiter, body, (contact) =>
    resolveSender(request, contact, identities),
  );
}

/**
 * The gate for a report that carries no contact details of its own (an order problem): the
 * sender is the signed-in account, referenced by subject only, and nothing the client posts is
 * kept. A request that is not signed in is refused.
 */
export async function admitContactlessEnquiry(
  request: FastifyRequest,
  reply: FastifyReply,
  rateLimiter: EnquiryRateLimiter,
): Promise<EnquiryAdmission> {
  return admit(request, reply, rateLimiter, {}, async () => {
    const auth = request.shopAuth;
    if (auth?.kind !== "user") {
      throw new ShopApiError(SHOP_API_ERROR_CODES.VALIDATION, "Sign in to send this report", 400);
    }
    return {
      kind: "account",
      identitySubjectId: auth.subject,
      contactName: null,
      contactEmail: null,
    };
  });
}

async function admit(
  request: FastifyRequest,
  reply: FastifyReply,
  rateLimiter: EnquiryRateLimiter,
  body: EnquiryContactBody,
  resolve: (body: EnquiryContactBody) => Promise<EnquirySender>,
): Promise<EnquiryAdmission> {
  requireShopScope(request, "shop.write");
  if (body.website?.trim()) {
    request.log.info("enquiry_honeypot_rejected");
    return { kind: "honeypot" };
  }
  const sender = await resolve(body);
  let decision: Awaited<ReturnType<EnquiryRateLimiter["consume"]>>;
  try {
    decision = await rateLimiter.consume({
      clientIp: admissionClientIp(request),
      senderKey: enquirySenderRateKey(sender),
    });
  } catch (error) {
    // Losing an enquiry costs more than a short window without limits while Redis recovers.
    request.log.warn({ err: error }, "enquiry_rate_limit_unavailable");
    decision = { allowed: true };
  }
  if (!decision.allowed) {
    reply.header("retry-after", String(decision.retryAfterSeconds));
    throw new ShopApiError(
      SHOP_API_ERROR_CODES.RATE_LIMITED,
      "Too many enquiries. Try again later.",
      429,
    );
  }
  return { kind: "admitted", sender };
}
