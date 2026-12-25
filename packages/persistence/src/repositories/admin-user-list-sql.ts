import {
  bidIdentityDirectory,
  bidUserProfile,
  laxAuctionsUse,
  type userKycStatusEnum,
  type userStaffRoleEnum,
} from "@auction/db/schema";
import { normalizeStaffRoles } from "@auction/types";
import {
  type SQL,
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import type {
  AdminUserListFilter,
  AdminUserListSort,
  AdminUserMatchFilter,
} from "../interfaces/admin-user.repository.js";
import { activeIdentitySubject } from "../lib/bid-identity-directory-query.js";
import { containsPattern } from "../lib/like-pattern.js";
import { holdsStaffRoleNow, staffRolesInForceFor } from "../lib/staff-role-assignment-sql.js";

/** Joins a person's LAX Auctions record to the identity directory: `leftJoin(laxAuctionsUse, laxAuctionsUseJoin)`. */
export const laxAuctionsUseJoin = eq(laxAuctionsUse.subjectId, bidIdentityDirectory.subjectId);

function laxAuctionsClause(filter: NonNullable<AdminUserListFilter["laxAuctions"]>): SQL {
  switch (filter) {
    case "joined":
      return isNotNull(laxAuctionsUse.joinedAt);
    case "existing":
      return and(isNotNull(laxAuctionsUse.firstSignedInAt), isNull(laxAuctionsUse.joinedAt)) as SQL;
    case "signed_in":
      return isNotNull(laxAuctionsUse.firstSignedInAt);
    case "none":
      // Joined but not finished, and everyone from before recording started, have no first sign-in.
      return isNull(laxAuctionsUse.firstSignedInAt);
  }
}

export function buildAdminUserListWhere(filter: AdminUserMatchFilter): SQL | undefined {
  const clauses: SQL[] = [activeIdentitySubject()];

  const q = filter.q?.trim();
  if (q) {
    const searchClause = or(
      ilike(bidIdentityDirectory.email, containsPattern(q)),
      ilike(bidIdentityDirectory.name, containsPattern(q)),
      ilike(bidUserProfile.mobile, containsPattern(q)),
    );
    if (searchClause) clauses.push(searchClause);
  }

  if (filter.role) {
    const roleClause =
      filter.role === "client"
        ? or(eq(bidUserProfile.role, "client"), isNull(bidUserProfile.userId))
        : eq(bidUserProfile.role, filter.role);
    if (roleClause) clauses.push(roleClause);
  }

  if (filter.staffRole) {
    // Anyone holding the role now, not only those it is shown for.
    clauses.push(holdsStaffRoleNow(bidIdentityDirectory.subjectId, filter.staffRole));
  }

  if (filter.accountStatus === "active") {
    clauses.push(isNull(bidUserProfile.suspendedAt));
  } else if (filter.accountStatus === "suspended" || filter.suspendedOnly) {
    clauses.push(isNotNull(bidUserProfile.suspendedAt));
  }

  if (filter.emailVerified !== undefined) {
    clauses.push(eq(bidIdentityDirectory.emailVerified, filter.emailVerified));
  }

  if (filter.emailStatus) {
    const emailStatusClause =
      filter.emailStatus === "ok"
        ? or(eq(bidUserProfile.emailStatus, "ok"), isNull(bidUserProfile.userId))
        : eq(bidUserProfile.emailStatus, filter.emailStatus);
    if (emailStatusClause) clauses.push(emailStatusClause);
  }

  if (filter.kycStatuses?.length) {
    clauses.push(
      inArray(
        bidUserProfile.kycStatus,
        filter.kycStatuses as (typeof userKycStatusEnum.enumValues)[number][],
      ),
    );
  } else if (filter.kycStatus) {
    const kycClause =
      filter.kycStatus === "unverified"
        ? or(eq(bidUserProfile.kycStatus, "unverified"), isNull(bidUserProfile.userId))
        : eq(bidUserProfile.kycStatus, filter.kycStatus);
    if (kycClause) clauses.push(kycClause);
  }

  if (filter.persona === "none") {
    clauses.push(isNull(bidUserProfile.signupPersona));
  } else if (filter.persona) {
    clauses.push(eq(bidUserProfile.signupPersona, filter.persona));
  }

  if (filter.deletionRequestedOnly) {
    clauses.push(isNotNull(bidIdentityDirectory.deletionRequestedAt));
  }

  if (filter.hasMobile === true) {
    const hasMobileClause = and(
      isNotNull(bidUserProfile.mobile),
      sql`trim(${bidUserProfile.mobile}) <> ''`,
    );
    if (hasMobileClause) clauses.push(hasMobileClause);
  } else if (filter.hasMobile === false) {
    const noMobileClause = or(
      isNull(bidUserProfile.mobile),
      sql`trim(coalesce(${bidUserProfile.mobile}, '')) = ''`,
    );
    if (noMobileClause) clauses.push(noMobileClause);
  }

  if (filter.createdFrom) {
    clauses.push(gte(bidIdentityDirectory.identityCreatedAt, filter.createdFrom));
  }
  if (filter.createdToExclusive) {
    clauses.push(lt(bidIdentityDirectory.identityCreatedAt, filter.createdToExclusive));
  }

  if (filter.kycVerifiedFrom) {
    clauses.push(gte(bidUserProfile.kycVerifiedAt, filter.kycVerifiedFrom));
  }
  if (filter.kycVerifiedToExclusive) {
    clauses.push(lt(bidUserProfile.kycVerifiedAt, filter.kycVerifiedToExclusive));
  }

  if (filter.laxAuctions) {
    clauses.push(laxAuctionsClause(filter.laxAuctions));
  }
  if (filter.laxFirstFrom) {
    clauses.push(gte(laxAuctionsUse.firstSignedInAt, filter.laxFirstFrom));
  }
  if (filter.laxFirstToExclusive) {
    clauses.push(lt(laxAuctionsUse.firstSignedInAt, filter.laxFirstToExclusive));
  }

  return clauses.length > 0 ? and(...clauses) : undefined;
}

export function buildAdminUserListOrderBy(sort: AdminUserListSort | undefined) {
  switch (sort ?? "created_desc") {
    case "created_asc":
      return asc(bidIdentityDirectory.identityCreatedAt);
    case "name_asc":
      return asc(bidIdentityDirectory.name);
    case "name_desc":
      return desc(bidIdentityDirectory.name);
    case "kyc_status":
      return asc(bidUserProfile.kycStatus);
    case "lax_first_desc":
      // Newest first, people with no first sign-in last, newest account first among those.
      return sql`${laxAuctionsUse.firstSignedInAt} desc nulls last, ${bidIdentityDirectory.identityCreatedAt} desc`;
    default:
      return desc(bidIdentityDirectory.identityCreatedAt);
  }
}

/** Shared projection for list and detail list-shaped fields. */
export const adminUserListSelect = {
  id: bidIdentityDirectory.subjectId,
  email: bidIdentityDirectory.email,
  name: bidIdentityDirectory.name,
  firstName: bidUserProfile.firstName,
  lastName: bidUserProfile.lastName,
  role: sql<string>`coalesce(${bidUserProfile.role}, 'client')`,
  staffRole: bidUserProfile.staffRole,
  staffRoles: staffRolesInForceFor(bidIdentityDirectory.subjectId),
  createdAt: bidIdentityDirectory.identityCreatedAt,
  updatedAt: sql<Date>`greatest(${bidUserProfile.updatedAt}, ${bidIdentityDirectory.replicatedAt})`,
  suspendedAt: bidUserProfile.suspendedAt,
  image: bidIdentityDirectory.image,
  mobile: bidUserProfile.mobile,
  mobileCountry: bidUserProfile.mobileCountry,
  emailVerified: bidIdentityDirectory.emailVerified,
  emailStatus: sql<string>`coalesce(${bidUserProfile.emailStatus}, 'ok')`,
  signupPersona: bidUserProfile.signupPersona,
  kycStatus: sql<string>`coalesce(${bidUserProfile.kycStatus}, 'unverified')`,
  kycVerifiedAt: bidUserProfile.kycVerifiedAt,
  kycRetryCount: sql<number>`coalesce(${bidUserProfile.kycRetryCount}, 0)::int`,
  deletionRequestedAt: bidIdentityDirectory.deletionRequestedAt,
  laxAuctionsJoinedAt: laxAuctionsUse.joinedAt,
  laxAuctionsFirstSignedInAt: laxAuctionsUse.firstSignedInAt,
  laxAuctionsLastSignedInAt: laxAuctionsUse.lastSignedInAt,
} as const;

export function mapAdminUserListRow(r: {
  id: string;
  email: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  role: string;
  staffRole: (typeof userStaffRoleEnum.enumValues)[number] | null;
  staffRoles: readonly string[];
  createdAt: Date;
  updatedAt: Date;
  suspendedAt: Date | null;
  image: string | null;
  mobile: string | null;
  mobileCountry: string | null;
  emailVerified: boolean;
  emailStatus: string;
  signupPersona: string | null;
  kycStatus: string;
  kycVerifiedAt: Date | null;
  kycRetryCount: number;
  deletionRequestedAt: Date | null;
  laxAuctionsJoinedAt: Date | null;
  laxAuctionsFirstSignedInAt: Date | null;
  laxAuctionsLastSignedInAt: Date | null;
}) {
  return {
    id: r.id,
    email: r.email,
    name: r.name,
    firstName: r.firstName ?? null,
    lastName: r.lastName ?? null,
    role: r.role,
    staffRole: r.staffRole ?? null,
    staffRoles: normalizeStaffRoles(r.staffRoles),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    suspendedAt: r.suspendedAt ?? null,
    image: r.image ?? null,
    mobile: r.mobile ?? null,
    mobileCountry: r.mobileCountry ?? null,
    emailVerified: r.emailVerified,
    emailStatus: r.emailStatus,
    signupPersona: r.signupPersona ?? null,
    twoFactorEnabled: false,
    kycStatus: r.kycStatus,
    kycVerifiedAt: r.kycVerifiedAt ?? null,
    kycRetryCount: r.kycRetryCount,
    deletionRequestedAt: r.deletionRequestedAt ?? null,
    laxAuctionsJoinedAt: r.laxAuctionsJoinedAt ?? null,
    laxAuctionsFirstSignedInAt: r.laxAuctionsFirstSignedInAt ?? null,
    laxAuctionsLastSignedInAt: r.laxAuctionsLastSignedInAt ?? null,
  };
}
