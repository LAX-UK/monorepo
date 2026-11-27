import type { AuctionsSignInProfile } from "@auction/validators";

/** A LAX account as the white-label sign-in sees it. */
export type SsoAccount = AuctionsSignInProfile & {
  id: string;
  suspended: boolean;
  /** A LAX staff account, not a personal client account. */
  staff: boolean;
  deletionRequested: boolean;
};

/** Resolves the signed-in LAX user from the request's session cookie. */
export interface SsoSessionReader {
  currentUserId(headers: Headers): Promise<string | null>;
}

/** Ends the LAX session behind the request; returns the Set-Cookie values that clear it. */
export interface SsoSessionTerminator {
  signOut(headers: Headers): Promise<string[]>;
}

export interface SsoAccountReader {
  findById(userId: string): Promise<SsoAccount | null>;
}
