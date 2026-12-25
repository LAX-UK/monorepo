import crypto from "node:crypto";
import type { BidAmountChannel } from "./bid-amount-channel.js";

/** How long a confirmation stays good after the server asks for it. */
export const LARGE_BID_CONFIRMATION_TTL_MS = 10 * 60 * 1000;

/** The shortest signing secret the service accepts. */
export const LARGE_BID_CONFIRMATION_MIN_SECRET_LENGTH = 32;

/**
 * What a confirmation is bound to. The token proves that this person was shown this exact amount
 * for this lot, on this channel, for this account, and said yes within the last ten minutes.
 */
export type LargeBidConfirmationClaims = {
  /** The person who confirms: the bidder, or the clerk on a staff channel. */
  userId: string;
  buyerLegalEntityId: string;
  lotId: string;
  channel: BidAmountChannel;
  /** What the action commits to, in pence. */
  amountMinor: bigint;
};

export type IssuedLargeBidConfirmation = { token: string; tokenId: string; expiresAt: Date };

/** Why a token was not accepted. Logged and counted; never sent to the client. */
export type LargeBidConfirmationRejection =
  | "malformed"
  | "signature"
  | "expired"
  | "user"
  | "account"
  | "lot"
  | "channel"
  | "amount"
  /** A genuine token that was already used: the use store says so, not the token. */
  | "used";

export type LargeBidConfirmationVerdict =
  | { ok: true; tokenId: string }
  | { ok: false; reason: LargeBidConfirmationRejection };

/** Issues and checks confirmation tokens. Knows nothing about whether a token was used. */
export interface ILargeBidConfirmationTokens {
  issue(claims: LargeBidConfirmationClaims): IssuedLargeBidConfirmation;
  /** Checks the signature, the expiry and every claim against what the request is for. */
  verify(token: string, expected: LargeBidConfirmationClaims): LargeBidConfirmationVerdict;
}

type Payload = {
  /** Token id. */
  i: string;
  u: string;
  b: string;
  l: string;
  c: string;
  /** Amount in pence, as a decimal string (a bigint does not survive JSON). */
  a: string;
  /** Expiry, in milliseconds since the epoch. */
  e: number;
};

const CHANNELS: ReadonlySet<string> = new Set<BidAmountChannel>([
  "web",
  "auto_bid",
  "absentee",
  "telephone",
  "saleroom",
]);

function isPayload(value: unknown): value is Payload {
  if (typeof value !== "object" || value === null) return false;
  const p = value as Record<string, unknown>;
  return (
    typeof p.i === "string" &&
    p.i.length > 0 &&
    typeof p.u === "string" &&
    typeof p.b === "string" &&
    typeof p.l === "string" &&
    typeof p.c === "string" &&
    CHANNELS.has(p.c) &&
    typeof p.a === "string" &&
    /^\d+$/.test(p.a) &&
    typeof p.e === "number" &&
    Number.isFinite(p.e)
  );
}

export type HmacLargeBidConfirmationTokensDeps = {
  secret: string;
  now?: () => Date;
  newTokenId?: () => string;
};

/**
 * An HMAC-SHA256 token in the style of the enquiry draft token: a base64url payload and its
 * signature. The token id inside it is what the use store records, so a token works once.
 */
export class HmacLargeBidConfirmationTokens implements ILargeBidConfirmationTokens {
  private readonly now: () => Date;
  private readonly newTokenId: () => string;

  constructor(private readonly deps: HmacLargeBidConfirmationTokensDeps) {
    if (deps.secret.length < LARGE_BID_CONFIRMATION_MIN_SECRET_LENGTH) {
      throw new Error(
        `The large-bid confirmation secret must be at least ${LARGE_BID_CONFIRMATION_MIN_SECRET_LENGTH} characters`,
      );
    }
    this.now = deps.now ?? (() => new Date());
    this.newTokenId = deps.newTokenId ?? (() => crypto.randomUUID());
  }

  issue(claims: LargeBidConfirmationClaims): IssuedLargeBidConfirmation {
    const tokenId = this.newTokenId();
    const expiresAt = new Date(this.now().getTime() + LARGE_BID_CONFIRMATION_TTL_MS);
    const payload: Payload = {
      i: tokenId,
      u: claims.userId,
      b: claims.buyerLegalEntityId,
      l: claims.lotId,
      c: claims.channel,
      a: claims.amountMinor.toString(),
      e: expiresAt.getTime(),
    };
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return { token: `${body}.${this.sign(body)}`, tokenId, expiresAt };
  }

  verify(token: string, expected: LargeBidConfirmationClaims): LargeBidConfirmationVerdict {
    const parts = token.split(".");
    const [body, signature] = parts;
    if (parts.length !== 2 || !body || !signature) return { ok: false, reason: "malformed" };
    const wanted = Buffer.from(this.sign(body));
    const given = Buffer.from(signature);
    if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) {
      return { ok: false, reason: "signature" };
    }
    let payload: unknown;
    try {
      payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    } catch {
      return { ok: false, reason: "malformed" };
    }
    if (!isPayload(payload)) return { ok: false, reason: "malformed" };
    if (payload.e <= this.now().getTime()) return { ok: false, reason: "expired" };
    if (payload.u !== expected.userId) return { ok: false, reason: "user" };
    if (payload.b !== expected.buyerLegalEntityId) return { ok: false, reason: "account" };
    if (payload.l !== expected.lotId) return { ok: false, reason: "lot" };
    if (payload.c !== expected.channel) return { ok: false, reason: "channel" };
    if (payload.a !== expected.amountMinor.toString()) return { ok: false, reason: "amount" };
    return { ok: true, tokenId: payload.i };
  }

  private sign(body: string): string {
    return crypto.createHmac("sha256", this.deps.secret).update(body).digest("base64url");
  }
}
