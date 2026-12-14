import type { AuctionsBidderProfile } from "@auction/identity-contracts";

/** The browser's issuer sign-in, read from the session row (never the cookie cache). */
export type WhiteLabelSession = { subjectId: string; sessionId: string };

export interface WhiteLabelSessionReader {
  current(headers: Headers): Promise<WhiteLabelSession | null>;
}

/**
 * Whether the account may be used. Anything but `usable` never gets a token: `unusable` is
 * disabled or merged into another subject, `deleting` is a deletion that hasn't finished.
 */
export type WhiteLabelSubjectStatus = "usable" | "unusable" | "deleting";

/** What Identity itself knows about the person. */
export type WhiteLabelSubject = {
  email: string;
  emailVerified: boolean;
  status: WhiteLabelSubjectStatus;
};

export interface WhiteLabelSubjectReader {
  find(subjectId: string): Promise<WhiteLabelSubject | null>;
}

/** The facts the sign-in policy needs about this sign-in (see `white-label-sign-in.policy.ts`). */
export type WhiteLabelAssuranceFacts = {
  isStaff: boolean;
  /** The person's staff or organisation policy asks for two-step verification (D35). */
  twoStepRequired: boolean;
  /** This browser's sign-in has passed two-step verification. */
  twoStepCompleted: boolean;
};

export interface WhiteLabelAssuranceReader {
  read(session: WhiteLabelSession): Promise<WhiteLabelAssuranceFacts>;
}

/** Why Bid couldn't be asked; logged, never shown. */
export type WhiteLabelBidderUnavailableCause =
  | "not_configured"
  | "timeout"
  | "network"
  | "rejected"
  | "invalid_response";

export class WhiteLabelBidderUnavailableError extends Error {
  constructor(
    readonly code: WhiteLabelBidderUnavailableCause,
    readonly status?: number,
  ) {
    super(`auctions_bidder_${code}`);
    this.name = "WhiteLabelBidderUnavailableError";
  }
}

/** Bid's answer about the bidder; rejects with `WhiteLabelBidderUnavailableError`. */
export interface WhiteLabelBidderReader {
  read(subjectId: string): Promise<AuctionsBidderProfile>;
}

/**
 * Tells Bid that a lax auctions token was issued. Fire and forget: `record` returns at once, never
 * throws and never delays the sign-in. An implementation handles its own failures and logging.
 */
export interface WhiteLabelSignInRecorder {
  record(subjectId: string): void;
}

export interface WhiteLabelTokenSigner {
  sign(claims: Record<string, unknown>): string;
}

/** Ends this browser's issuer sign-in the way a product sign-out does. */
export interface WhiteLabelBrowserSignOut {
  end(headers: Headers, session: WhiteLabelSession): Promise<{ ok: boolean; setCookies: string[] }>;
}

export type Clock = () => number;
