import type { ClickIds, HashedUserData, MarketingUserRef } from "@auction/types";

export type ResolvedUserIdentity = HashedUserData;

export interface IUserIdentityResolver {
  /** `clickIds` from the event, when present, are used instead of the per-user stored ones. */
  resolve(userRef: MarketingUserRef, clickIds?: ClickIds): Promise<ResolvedUserIdentity>;
}
