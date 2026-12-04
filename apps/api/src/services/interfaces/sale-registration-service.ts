import type {
  SaleRegistrationAdminRow,
  SaleRegistrationRow,
} from "@auction/persistence/interfaces";
import type { Result } from "neverthrow";

export type { SaleRegistrationAdminRow, SaleRegistrationRow };

export type SaleRegistrationServiceError = {
  message: string;
  status: number;
  code?: string;
  /** Set on a lost decision: the status the registration holds now. */
  currentStatus?: SaleRegistrationRow["status"];
};

export interface ISaleRegistrationBuyerService {
  listMineForSale(input: { userId: string; saleId: string }): Promise<SaleRegistrationRow[]>;
  /**
   * The paddle the account holds for the sale, whether the bidder asked for it, the desk made it or
   * it was given at their first bid; `null` until there is one. Only the caller's own number.
   */
  findMyPaddle(input: {
    userId: string;
    saleId: string;
    buyerLegalEntityId: string;
  }): Promise<number | null>;
  requestRegistration(input: {
    userId: string;
    saleId: string;
    buyerLegalEntityId: string;
    bidLimit?: number | undefined;
  }): Promise<Result<SaleRegistrationRow, SaleRegistrationServiceError>>;
}

export interface ISaleRegistrationAdminService {
  listForSaleAdmin(input: {
    saleId: string;
    status?: "pending" | "approved" | "rejected" | "withdrawn" | undefined;
  }): Promise<SaleRegistrationAdminRow[]>;
  approve(input: {
    saleId: string;
    registrationId: string;
    decidedByUserId: string;
  }): Promise<Result<void, SaleRegistrationServiceError>>;
  reject(input: {
    saleId: string;
    registrationId: string;
    decidedByUserId: string;
    reason?: string | undefined;
  }): Promise<Result<void, SaleRegistrationServiceError>>;
  updateBidLimit(input: {
    saleId: string;
    registrationId: string;
    bidLimit: number | null;
    decidedByUserId: string;
  }): Promise<Result<void, SaleRegistrationServiceError>>;
}

export interface ISaleRegistrationService
  extends ISaleRegistrationBuyerService,
    ISaleRegistrationAdminService {}
