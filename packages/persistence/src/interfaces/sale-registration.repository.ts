import type { SaleRegistrationOrigin } from "@auction/db/schema";
import type { LegalEntityMemberRole } from "@auction/types";

export type SaleRegistrationRow = {
  id: string;
  saleId: string;
  userId: string;
  buyerLegalEntityId: string;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  requestedAt: Date;
  decidedAt: Date | null;
  decidedByUserId: string | null;
  bidLimit: string | null;
  paddleNumber: number | null;
  checkedInAt: Date | null;
  laxNotes: string | null;
  rejectionReason: string | null;
  /** How the registration came to exist: asked for, made at the desk, or made for a bidder who needs none. */
  origin: SaleRegistrationOrigin;
};

export type SaleRegistrationAdminRow = SaleRegistrationRow & {
  userEmail: string | null;
  userName: string | null;
  buyerLegalEntityDisplayName: string | null;
  /** Current membership role for (buyerLegalEntityId, userId); null if no active row. */
  memberRole: LegalEntityMemberRole | null;
  kycStatus: string | null;
};

export type InsertSaleRegistrationInput = {
  saleId: string;
  userId: string;
  buyerLegalEntityId: string;
  bidLimit: string | null;
};

export interface ISaleRegistrationRepository {
  listBySaleAndUser(saleId: string, userId: string): Promise<SaleRegistrationRow[]>;
  findBySaleUserEntity(
    saleId: string,
    userId: string,
    buyerLegalEntityId: string,
  ): Promise<SaleRegistrationRow | null>;
  findByIdAndSale(registrationId: string, saleId: string): Promise<SaleRegistrationRow | null>;
  insert(input: InsertSaleRegistrationInput): Promise<SaleRegistrationRow | null>;
  reactivateToPending(id: string, bidLimit: string | null): Promise<SaleRegistrationRow | null>;
  /** Approves a registration that is still pending; null when it is no longer pending. */
  setApproved(registrationId: string, decidedByUserId: string): Promise<SaleRegistrationRow | null>;
  /** Rejects a registration that is still pending; null when it is no longer pending. */
  setRejected(
    registrationId: string,
    decidedByUserId: string,
    reason: string | null,
  ): Promise<SaleRegistrationRow | null>;
  /**
   * Changes the limit of a registration that is still approved and returns the limit it replaced;
   * null when the registration is not approved.
   */
  updateBidLimit(
    registrationId: string,
    bidLimit: string | null,
    decidedByUserId: string,
  ): Promise<{ row: SaleRegistrationRow; previousBidLimit: string | null } | null>;
  listForAdmin(input: {
    saleId: string;
    status?: "pending" | "approved" | "rejected" | "withdrawn" | undefined;
  }): Promise<SaleRegistrationAdminRow[]>;
}
