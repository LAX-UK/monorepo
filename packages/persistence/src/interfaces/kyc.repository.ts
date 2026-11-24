import type {
  CreateKycVerificationInput,
  IKycSessionRepository,
  UpdateKycVerificationPatch,
} from "./kyc-session.repository.js";

export type { CreateKycVerificationInput, UpdateKycVerificationPatch };

export interface IKycRepository extends IKycSessionRepository {
  /**
   * Sum of pending exposure for a user across bids, payments, and submissions. `excludeLotId`
   * leaves out the user's winning bid on that lot, for a check that is about to replace it.
   */
  getPendingExposure(
    userId: string,
    opts?: { excludeLotId?: string },
  ): Promise<{ total: number; currency: string }>;
}
