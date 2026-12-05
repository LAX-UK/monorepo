import type { AdminCheckInCandidate } from "@/lib/data/http/admin.server";
import type { ServiceResult } from "../http/service-result";

export type AdminCheckInInput = {
  saleId: string;
  userId: string;
  buyerLegalEntityId: string;
  assignPaddle: boolean;
  bidLimit?: number | undefined;
  paddleNumber?: number | undefined;
};

export type AdminCheckInResult = {
  registrationId: string;
  paddleNumber: number | null;
  checkedInAt: string;
  bidLimit?: string;
};

export type AdminPaddleChangeResult = {
  paddleNumber: number;
  /** The number given up; null when the bidder held none. */
  previousPaddleNumber: number | null;
};

export type AdminPaddlePlaceBidInput = {
  saleId: string;
  lotId: string;
  paddleNumber: number;
  amount: number;
  maxAutoBidAmount?: number | undefined;
};

export interface IAdminPaddleService {
  checkInCandidates(
    saleId: string,
    q: string,
  ): Promise<ServiceResult<{ items: AdminCheckInCandidate[] }>>;
  checkIn(input: AdminCheckInInput): Promise<ServiceResult<AdminCheckInResult>>;
  /** Gives the bidder a different paddle (the number typed, or the next one never used in the sale). */
  changePaddle(
    saleId: string,
    registrationId: string,
    paddleNumber?: number | undefined,
  ): Promise<ServiceResult<AdminPaddleChangeResult>>;
  /** Marks a checked-in bidder as not arrived; they keep their paddle. */
  undoCheckIn(saleId: string, registrationId: string): Promise<ServiceResult<{ ok: true }>>;
  placeBid(input: AdminPaddlePlaceBidInput): Promise<ServiceResult<{ bidId: string }>>;
}
