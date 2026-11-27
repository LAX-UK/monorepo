import type { AuctionsBidderProfile } from "@auction/identity-contracts";

/** The browser's issuer sign-in, read from the session row (never the cookie cache). */
export type WhiteLabelSession = { subjectId: string; sessionId: string };

export interface WhiteLabelSessionReader {
  current(headers: Headers): Promise<WhiteLabelSession | null>;
}

/** What Identity itself knows about the person. */
export type WhiteLabelSubject = {
  email: string;
  emailVerified: boolean;
  /** Disabled, merged into another subject, or deletion requested: never gets a token. */
  usable: boolean;
};

export interface WhiteLabelSubjectReader {
  find(subjectId: string): Promise<WhiteLabelSubject | null>;
}

/** Bid's answer about the bidder; rejects when Bid can't be asked. */
export interface WhiteLabelBidderReader {
  read(subjectId: string): Promise<AuctionsBidderProfile>;
}

export interface WhiteLabelTokenSigner {
  sign(claims: Record<string, unknown>): string;
}

/** Ends this browser's issuer sign-in the way a product sign-out does. */
export interface WhiteLabelBrowserSignOut {
  end(headers: Headers, session: WhiteLabelSession): Promise<{ ok: boolean; setCookies: string[] }>;
}

export type Clock = () => number;
