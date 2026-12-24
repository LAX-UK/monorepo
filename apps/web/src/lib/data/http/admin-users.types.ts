import type { AdminAmlScreeningRow } from "@/lib/data/http/compliance.server";
import type { SignInMethodKinds } from "@auction/identity-contracts";
import type { LegalEntity } from "@auction/types";
import type { adminUserListLaxAuctionsFilterEnum } from "@auction/validators";
import type { z } from "zod";

export type AdminUserRow = {
  id: string;
  email: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  role: string;
  /** The one role shown for the person. Display only. */
  staffRole: string | null;
  /** Roles in force now; decide what the person may do. */
  staffRoles?: string[];
  /** Holds a LAX Admin role now, which makes the account staff even when `role` is client. */
  holdsLaxAdminRole?: boolean;
  createdAt: string;
  updatedAt: string;
  suspendedAt: string | null;
  image: string | null;
  mobile: string | null;
  mobileCountry: string | null;
  emailVerified: boolean;
  emailStatus: string;
  signupPersona: string | null;
  twoFactorEnabled: boolean;
  kycStatus: string;
  kycVerifiedAt: string | null;
  kycRetryCount: number;
  deletionRequestedAt: string | null;
  /** When the account was created during a LAX Auctions sign-in; null when not recorded. */
  laxAuctionsJoinedAt?: string | null;
  /** The first time LAX Account signed this person in to LAX Auctions; null when not recorded. */
  laxAuctionsFirstSignedInAt?: string | null;
  /** The latest such sign-in; null when not recorded. */
  laxAuctionsLastSignedInAt?: string | null;
};

export type AdminUserLaxAuctionsFilter = z.infer<typeof adminUserListLaxAuctionsFilterEnum>;

export type GetAdminUserListParams = {
  q?: string;
  limit?: number;
  offset?: number;
  role?: string;
  staffRole?: string;
  suspendedOnly?: boolean;
  accountStatus?: "active" | "suspended";
  emailVerified?: boolean;
  emailStatus?: "ok" | "bounced" | "complained";
  kycStatus?: string;
  kycStatuses?: string[];
  persona?: "individual" | "organisation" | "none";
  deletionRequestedOnly?: boolean;
  hasMobile?: boolean;
  createdFrom?: string;
  createdTo?: string;
  kycVerifiedFrom?: string;
  kycVerifiedTo?: string;
  laxAuctions?: AdminUserLaxAuctionsFilter;
  laxFirstFrom?: string;
  laxFirstTo?: string;
  sort?: string;
};

export type AdminUserDetailPayload = AdminUserRow & {
  securityStatusAvailable: boolean;
  /** Null ("Not available") when the issuer could not say which kinds of sign-in method exist. */
  signInMethodKinds: SignInMethodKinds | null;
  suspendedReason: string | null;
  dateOfBirth: string | null;
  emailStatusChangedAt: string | null;
  pendingNewEmail: string | null;
  emailChangeExpiresAt: string | null;
  currentKycSessionId: string | null;
  amlHoldStatus: string | null;
  amlHoldReason: string | null;
  amlHoldAt: string | null;
  /** When the account was created during a LAX Auctions sign-in; null when not recorded. */
  laxAuctionsJoinedAt: string | null;
  /** The first time LAX Account signed this person in to LAX Auctions; null when not recorded. */
  laxAuctionsFirstSignedInAt: string | null;
  /** The latest such sign-in; null when not recorded. */
  laxAuctionsLastSignedInAt: string | null;
  /**
   * ISO instant LAX Auctions recording started; null when it has not started, and for a viewer
   * who cannot open Clients.
   */
  laxAuctionsRecordedFrom: string | null;
};

export type AdminKycSessionRow = {
  id: string;
  provider: string;
  providerSessionId: string;
  providerAttemptId: string | null;
  status: string;
  verifiedFirstName: string | null;
  verifiedLastName: string | null;
  verifiedDateOfBirth: string | null;
  verifiedIdNumberLast4: string | null;
  verifiedIdCountry: string | null;
  verifiedIdType: string | null;
  verifiedIdExpiry: string | null;
  verifiedGender: string | null;
  verifiedNationality: string | null;
  verifiedCitizenship: string | null;
  verifiedPlaceOfBirth: string | null;
  verifiedYearOfBirth: string | null;
  verifiedIdNumber: string | null;
  verifiedDocState: string | null;
  verifiedIdValidFrom: string | null;
  decisionRiskScore: string | null;
  decisionIpCountry: string | null;
  decisionStatus: string | null;
  decisionReasonCode: number | null;
  decisionReasonLabel: string | null;
  createdAt: string;
  decisionAt: string | null;
};

export type AdminUserLookupRow = {
  id: string;
  name: string;
  email: string;
};

export type AdminUserActivityEntry = {
  id: string;
  createdAt: string;
  expiresAt: string;
  ipAddress: string | null;
};

export type AdminUserBidRow = {
  id: string;
  lotId: string;
  lotTitle: string;
  saleId: string | null;
  saleTitle: string | null;
  amount: string;
  isWinning: boolean;
  isAutoBid: boolean;
  placedVia: string | null;
  createdAt: Date;
};

export type { AdminAmlScreeningRow, LegalEntity };
