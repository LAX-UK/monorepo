import type { DomainEventConnection } from "../lib/domain-event.types.js";
import type { SalePaddleAllocation } from "./sale-paddle-allocator.js";

export type PaddleRegistrationRow = {
  registrationId: string;
  saleId: string;
  userId: string;
  buyerLegalEntityId: string;
  paddleNumber: number;
  bidLimit: string | null;
  /** When the desk checked the bidder in; null while they have not arrived. */
  checkedInAt: Date | null;
  userName: string | null;
  userEmail: string | null;
  kycStatus: string;
};

/** A paddle change: the allocation, and the number the registration held before it. */
export type PaddleChangeResult = SalePaddleAllocation & {
  /** The number held before this change; null when the registration held none. */
  previousPaddleNumber: number | null;
};

/** The registration whose check-in was undone, and the number it keeps. */
export type CheckInUndoResult = {
  registrationId: string;
  saleId: string;
  userId: string;
  buyerLegalEntityId: string;
  paddleNumber: number | null;
};

/**
 * Runs inside the transaction that wrote the change. What it records (the audit event) commits or
 * rolls back with the change, so a change is never saved without its record.
 */
export type PaddleWrittenHook<Result> = (
  tx: DomainEventConnection,
  result: Result,
) => Promise<void>;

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
  /** The approved registrations that hold a paddle and are checked in, in paddle order. */
  listRosterForSale(saleId: string): Promise<PaddleRegistrationRow[]>;
  /**
   * Gives the registration a different paddle. `requestedPaddleNumber` is a number chosen by staff;
   * without one it gets the lowest number never held in the sale. The check-in state is not
   * touched, and the number given up is never used again in the sale. Throws
   * {@link SalePaddleTakenError} when the number is held, now or earlier, by someone else.
   */
  changePaddle(
    input: {
      saleId: string;
      registrationId: string;
      requestedPaddleNumber: number | null;
    },
    onWritten?: PaddleWrittenHook<PaddleChangeResult>,
  ): Promise<PaddleChangeResult>;
  /**
   * Marks a checked-in registration as not arrived. The paddle stays with it. Returns null, and
   * does not call `onWritten`, when it was not checked in.
   */
  undoCheckIn(
    input: { saleId: string; registrationId: string },
    onWritten?: PaddleWrittenHook<CheckInUndoResult>,
  ): Promise<CheckInUndoResult | null>;
}
