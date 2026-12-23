import type { ComplianceHttpJson } from "./compliance-route-http.js";

export interface IKycHttpApplicationService {
  getStatus(userId: string): Promise<ComplianceHttpJson>;

  getLatestSession(userId: string): Promise<ComplianceHttpJson>;

  /** `kycSessionId` is set when a session was created or reused (not on a refusal). */
  createSession(
    userId: string,
    returnUrl: string,
  ): Promise<ComplianceHttpJson & { kycSessionId?: string }>;
}
