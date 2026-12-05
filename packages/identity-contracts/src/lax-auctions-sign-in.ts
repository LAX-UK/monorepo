import { z } from "zod";
import { INTERNAL_IDENTITY_ROUTE_PREFIX } from "./deletion-eligibility.js";

/**
 * Identity tells Bid that it issued a LAX Auctions sign-in token for a person. Bid stamps the time
 * with its own clock, so the body holds only the subject id and the two services never need to
 * agree on time. This module is the one source of truth for the path and the body, used by the
 * route Bid serves and the client Identity calls it with.
 */

/** Identity subject ids are opaque Better Auth ids: short, URL-safe. */
export const identitySubjectIdSchema = z
  .string()
  .min(1)
  .max(191)
  .regex(/^[A-Za-z0-9_-]+$/);

/** The route Bid serves under `/internal/identity`. */
export const LAX_AUCTIONS_SIGN_IN_SUBROUTE = "/lax-auctions/sign-ins";

/** The full path Identity calls on Bid. */
export const LAX_AUCTIONS_SIGN_IN_PATH = `${INTERNAL_IDENTITY_ROUTE_PREFIX}${LAX_AUCTIONS_SIGN_IN_SUBROUTE}`;

/** A request is one short id; anything larger is refused before it is read. */
export const LAX_AUCTIONS_SIGN_IN_BODY_MAX_BYTES = 512;

export const laxAuctionsSignInRequestSchema = z.object({ subjectId: identitySubjectIdSchema });

export type LaxAuctionsSignInRequest = z.infer<typeof laxAuctionsSignInRequestSchema>;

/**
 * Every well-formed request is answered `204` with no body, whether or not anything was
 * recorded, so the answer never says whether a subject exists or is a client.
 */
export const LAX_AUCTIONS_SIGN_IN_ACCEPTED_STATUS = 204;
