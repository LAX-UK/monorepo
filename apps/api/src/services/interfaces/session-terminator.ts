/** Ends every sign-in a person has, in every lax product. */
export interface ISessionTerminator {
  /** Returns how many sign-ins were ended; throws when the issuer could not do it. */
  revokeAllForUser(userId: string): Promise<number>;
}
