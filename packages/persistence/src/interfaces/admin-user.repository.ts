import type { StaffRoles, UserEmailStatus, UserKycStatus } from "@auction/types";

export type AdminUserListSort =
  | "created_desc"
  | "created_asc"
  | "name_asc"
  | "name_desc"
  | "kyc_status"
  | "lax_first_desc";

/** How a client relates to LAX Auctions: see `adminUserListLaxAuctionsFilterEnum`. */
export type AdminUserLaxAuctionsFilter = "joined" | "existing" | "signed_in" | "none";

export type AdminUserAccountStatus = "active" | "suspended";

export type AdminUserListFilter = {
  q?: string | undefined;
  limit: number;
  offset: number;
  role?: string | undefined;
  staffRole?: string | undefined;
  /** When true, only users with non-null `suspendedAt`. Legacy; prefer `accountStatus`. */
  suspendedOnly?: boolean | undefined;
  accountStatus?: AdminUserAccountStatus | undefined;
  emailVerified?: boolean | undefined;
  emailStatus?: UserEmailStatus | undefined;
  kycStatus?: UserKycStatus | undefined;
  kycStatuses?: UserKycStatus[] | undefined;
  persona?: "individual" | "organisation" | "none" | undefined;
  deletionRequestedOnly?: boolean | undefined;
  hasMobile?: boolean | undefined;
  createdFrom?: Date | undefined;
  createdToExclusive?: Date | undefined;
  kycVerifiedFrom?: Date | undefined;
  kycVerifiedToExclusive?: Date | undefined;
  laxAuctions?: AdminUserLaxAuctionsFilter | undefined;
  /** First LAX Auctions sign-in on or after this instant. */
  laxFirstFrom?: Date | undefined;
  /** First LAX Auctions sign-in before this instant. */
  laxFirstToExclusive?: Date | undefined;
  sort?: AdminUserListSort | undefined;
};

/** What decides which clients match, without the paging. */
export type AdminUserMatchFilter = Omit<AdminUserListFilter, "limit" | "offset">;

export type AdminUserListRow = {
  id: string;
  email: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  role: string;
  /** The one role shown for the person. Display only. */
  staffRole: string | null;
  /** Roles in force now; decides what the person may do. */
  staffRoles: StaffRoles;
  createdAt: Date;
  updatedAt: Date;
  suspendedAt: Date | null;
  image: string | null;
  mobile: string | null;
  mobileCountry: string | null;
  emailVerified: boolean;
  emailStatus: string;
  signupPersona: string | null;
  twoFactorEnabled: boolean;
  kycStatus: string;
  kycVerifiedAt: Date | null;
  kycRetryCount: number;
  deletionRequestedAt: Date | null;
  /** When the account was created during a LAX Auctions sign-in; null when not recorded. */
  laxAuctionsJoinedAt: Date | null;
  /** The first time LAX Account signed this person in to LAX Auctions; null when not recorded. */
  laxAuctionsFirstSignedInAt: Date | null;
  /** The latest such sign-in; null when not recorded. */
  laxAuctionsLastSignedInAt: Date | null;
};

export type AdminUserListResult = {
  rows: AdminUserListRow[];
  total: number;
};

export type AdminUserListSummary = {
  total: number;
  active: number;
  suspended: number;
  emailVerified: number;
  kycVerified: number;
  /** Staff-role counts within the current filter (includes `legacy` for null staff_role). */
  byStaffRole: Record<string, number>;
};

export type AdminUserDetail = AdminUserListRow & {
  suspendedReason: string | null;
  dateOfBirth: string | null;
  emailStatusChangedAt: Date | null;
  pendingNewEmail: string | null;
  emailChangeExpiresAt: Date | null;
  currentKycSessionId: string | null;
  amlHoldStatus: string | null;
  amlHoldReason: string | null;
  amlHoldAt: Date | null;
};

export type AdminKycSession = {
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
  createdAt: Date;
  decisionAt: Date | null;
};

export type AdminActivityEntry = {
  id: string;
  createdAt: Date;
  expiresAt: Date;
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

export type AdminUserBidListResult = {
  rows: AdminUserBidRow[];
  total: number;
};

export interface IAdminUserBidsReader {
  listForUser(
    userId: string,
    page: { limit: number; offset: number },
  ): Promise<AdminUserBidListResult>;
}

/** Directory browse + KPI summary (same filter predicate as list). */
export interface IAdminUserBrowseReader {
  list(filter: AdminUserListFilter): Promise<AdminUserListResult>;
  /** How many clients match the filter, whatever its paging. Same predicate as `list`. */
  count(filter: AdminUserMatchFilter): Promise<number>;
  summarize(filter: AdminUserListFilter): Promise<AdminUserListSummary>;
}

/** Detail and batch lookup reads (no directory filters). */
export interface IAdminUserDetailReader {
  getById(id: string): Promise<AdminUserDetail | null>;
  getByIds(ids: string[]): Promise<AdminUserListRow[]>;
}

export interface IAdminUserReader extends IAdminUserBrowseReader, IAdminUserDetailReader {}

export interface IAdminUserKycReader {
  listSessionsForUser(userId: string, limit?: number): Promise<AdminKycSession[]>;
}

export interface IAdminUserSuspender {
  /**
   * Suspends every account and records one audit event each in a single transaction, so a
   * batch is applied whole or not at all. `bulk` marks events that came from a bulk action.
   */
  suspendMany(input: {
    userIds: string[];
    reason: string;
    actorUserId: string;
    bulk: boolean;
  }): Promise<void>;
  /** Lifts the suspension on every account, with one audit event each, in one transaction. */
  unsuspendMany(input: { userIds: string[]; actorUserId: string; bulk: boolean }): Promise<void>;
}

export interface IAdminUserActivityReader {
  getRecentSessions(userId: string, limit: number): Promise<AdminActivityEntry[]>;
}
