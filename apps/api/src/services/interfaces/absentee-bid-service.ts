import type { LegalEntityMemberRole } from "@auction/types";
import type { Result } from "neverthrow";
import type { ScheduledMaximum } from "./scheduled-maximum.js";

export type AbsenteeBidServiceError = {
  message: string;
  status: number;
  code?: string;
  details?: Readonly<Record<string, string>>;
};

/** What a maximum came to; on an open lot, the own bid of the bidder and where it left them. */
export type ScheduledMaximumResult = {
  id: string;
  position?: "leading" | "outbid";
  currentPrice?: string;
};

export interface IAbsenteeBidService {
  schedule(input: {
    userId: string;
    lotId: string;
    buyerLegalEntityId: string;
    /** The acting member's role on the account; decides whether the sale needs a registration. */
    memberRole?: LegalEntityMemberRole | undefined;
    maxAmount: number;
    idempotencyKey?: string | undefined;
    /** The confirmation token sent back after a large maximum was flagged. */
    largeBidConfirmation?: string | undefined;
  }): Promise<Result<ScheduledMaximumResult, AbsenteeBidServiceError>>;
  /** The maximums waiting on a lot that has not opened, highest first. For staff reads only. */
  listScheduledForLot(lotId: string): Promise<ScheduledMaximum[]>;
  replayScheduledForLot(lotId: string): Promise<void>;
  /** Clears `executing` rows past lease (crash recovery). Safe for a cron; also called from replay. */
  expireStaleExecutingLeases(): Promise<void>;
}
