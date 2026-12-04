import type { SalePaddleAllocation } from "./sale-paddle-allocator.js";

export type PaddleRegistrationRow = {
  registrationId: string;
  saleId: string;
  userId: string;
  buyerLegalEntityId: string;
  paddleNumber: number;
  bidLimit: string | null;
  userName: string | null;
  userEmail: string | null;
  kycStatus: string;
};

export interface IPaddleRepository {
  findBySaleAndPaddle(saleId: string, paddleNumber: number): Promise<PaddleRegistrationRow | null>;
  findRegistrationById(
    saleId: string,
    registrationId: string,
  ): Promise<{
    id: string;
    saleId: string;
    userId: string;
    buyerLegalEntityId: string;
    status: string;
    paddleNumber: number | null;
    bidLimit: string | null;
    kycStatus: string;
    preferredPaddleNumber: number | null;
  } | null>;
  listRosterForSale(saleId: string): Promise<PaddleRegistrationRow[]>;
  /**
   * Gives the registration a paddle and marks it present, in one transaction. `requestedPaddleNumber`
   * is a number chosen by staff; without one the registration keeps its number or gets a new one.
   * Throws {@link SalePaddleTakenError} when the number is held, now or earlier, by someone else.
   */
  assignPaddle(input: {
    saleId: string;
    registrationId: string;
    requestedPaddleNumber: number | null;
    checkedInAt: Date;
  }): Promise<SalePaddleAllocation>;
  /** Takes the paddle off the registration and marks it absent. The number is never reused in the sale. */
  clearPaddle(registrationId: string): Promise<void>;
}
