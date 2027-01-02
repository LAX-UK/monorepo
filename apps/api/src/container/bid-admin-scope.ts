import {
  type ILegalEntityAccessPolicy,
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
