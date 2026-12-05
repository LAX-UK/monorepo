import type { SaleRegistrationOrigin } from "@auction/db/schema";
import type { LegalEntityMemberRole } from "@auction/types";
import type { DomainEventConnection } from "../lib/domain-event.types.js";
import type { SalePaddleAllocation } from "./sale-paddle-allocator.js";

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

/** An approved registration and the paddle it was given in the same transaction. */
export type ApprovedWithPaddle = {
  registration: SaleRegistrationRow;
  paddle: SalePaddleAllocation;
};

/** Runs inside the approval's transaction; what it records commits or rolls back with the approval. */
export type RegistrationApprovedHook = (
  tx: DomainEventConnection,
  approved: ApprovedWithPaddle,
) => Promise<void>;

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
  /**
   * Approves a registration that is still pending and gives it a paddle in one transaction: both
   * are saved, or neither. Returns null, writing nothing and not calling `onApproved`, when the
   * registration is no longer pending. Throws the allocator's errors (taken, exhausted) after
   * rolling back.
   */
  approveWithPaddle(
    registrationId: string,
    decidedByUserId: string,
    onApproved?: RegistrationApprovedHook,
  ): Promise<ApprovedWithPaddle | null>;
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
