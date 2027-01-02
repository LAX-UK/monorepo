import {
  type ILegalEntityAccessPolicy,
  type LegalEntity,
  type StaffSurface,
  SurfaceLegalEntityAccessPolicy,
} from "@auction/finance-runtime";

/** Which company this API's staff app may see: the surface is fixed here, never by a request. */
export type AccountingScope = {
  access: ILegalEntityAccessPolicy;
  surface: StaffSurface;
};

/** This API serves Bid admin, so it sees London Auction Xchange's books only. */
export const BID_ADMIN_SCOPE: AccountingScope = {
  access: new SurfaceLegalEntityAccessPolicy(),
  surface: "bid_admin",
};

/** The companies whose records Bid admin may read. */
export const BID_ADMIN_COMPANIES: readonly LegalEntity[] = BID_ADMIN_SCOPE.access.entitiesFor(
  BID_ADMIN_SCOPE.surface,
);
