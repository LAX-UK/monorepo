import {
  buildClientSummaryMetrics,
  sumCapturedPayments,
  sumSubmissionTotalsForSellers,
} from "@/lib/admin/admin-user-metrics";
import type { AdminUserSummaryMetrics } from "@/lib/admin/admin-user-metrics";
import {
  type BuildInput,
  type UserAttentionItem,
  buildUserAttentionItems,
} from "@/lib/admin/admin-user-readiness.vm";
import { loadAdminUserDetail } from "@/lib/admin/load-admin-user-detail";
import { type EmailChangeAccess, emailChangeAccessFor } from "@/lib/admin/staff-email-change";
import {
  type AdminKycSessionRow,
  type AdminPaymentRow,
  type AdminUserBidRow,
  getAdminArtistsByOwnerUserId,
  getAdminLotsWonByUser,
  getAdminOrganisationsForUser,
  getAdminPaymentsForUser,
  getAdminUserAmlScreenings,
  getAdminUserBids,
  getAdminUserKycSessions,
} from "@/lib/data/http/admin.server";
import type {
  AdminAmlScreeningRow,
  AdminSourceOfFundsRow,
} from "@/lib/data/http/compliance.server";
import { getAdminUserSourceOfFunds } from "@/lib/data/http/compliance.server";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import {
  AML_REVIEW_ACCESS,
  ARTIST_WRITE_ACCESS,
  CLIENT_BIDS_ACCESS,
  CLIENT_KYC_ACCESS,
  EMAIL_DELIVERY_READ_ACCESS,
  FINANCE_ACCESS,
  USER_MODERATION_ACCESS,
  USER_ROLE_MANAGEMENT_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import {
  type ArtistProfile,
  type LegalEntity,
  type Lot,
  type UserRole,
  userHasAccessTo,
} from "@auction/types";
import { redirect } from "next/navigation";
import { cache } from "react";

export type AdminClientDetailBundle = {
  user: Awaited<ReturnType<typeof loadAdminUserDetail>>;
  linkedArtists: ArtistProfile[];
  payments: AdminPaymentRow[];
  wonLots: Lot[];
  legalEntities: LegalEntity[];
  kycSessions: AdminKycSessionRow[];
  amlScreenings: AdminAmlScreeningRow[];
  canViewAml: boolean;
  canViewSof: boolean;
  sofCases: AdminSourceOfFundsRow[];
  canViewFinance: boolean;
  canViewBids: boolean;
  canViewKyc: boolean;
  canManageRoles: boolean;
  canModerate: boolean;
  emailChange: EmailChangeAccess;
  canWriteArtists: boolean;
  bids: AdminUserBidRow[];
  bidsTotal: number;
  lifetimeSpend: number;
  submissionsCount: number;
  amlScreeningBySessionId: Record<string, AdminAmlScreeningRow>;
  attentionItems: UserAttentionItem[];
  summaryMetrics: AdminUserSummaryMetrics;
  legalEntitiesForActions: { id: string; displayName: string; role: string | null }[];
};

export const loadAdminClientDetail = cache(
  async (userId: string): Promise<AdminClientDetailBundle> => {
    const user = await loadAdminUserDetail(userId);
    if (user.role === "staff") {
      redirect(`/admin/staff/${userId}`);
    }

    const sessionUser = await getServerSessionUser();
    const actorRole = (sessionUser?.role ?? "client") as UserRole;
    const actorStaff = sessionUser?.staffRoles;
    const canViewAml =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, AML_REVIEW_ACCESS);
    const canViewSof = canViewAml;
    const canViewFinance =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, FINANCE_ACCESS);
    const canViewBids =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, CLIENT_BIDS_ACCESS);
    const canViewKyc =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, CLIENT_KYC_ACCESS);
    const canManageRoles =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, USER_ROLE_MANAGEMENT_ACCESS);
    const canModerate =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, USER_MODERATION_ACCESS);
    const canViewEmailDelivery =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, EMAIL_DELIVERY_READ_ACCESS);
    const canWriteArtists =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, ARTIST_WRITE_ACCESS);

    const [
      linkedArtists,
      payments,
      wonLots,
      organisations,
      kycSessions,
      amlScreenings,
      bidsResult,
      sofCases,
    ] = await Promise.all([
      getAdminArtistsByOwnerUserId(user.id).catch(() => []),
      canViewFinance ? getAdminPaymentsForUser(user.id).catch(() => []) : Promise.resolve([]),
      getAdminLotsWonByUser(user.id).catch(() => []),
      getAdminOrganisationsForUser(user.id).catch(() => []),
      canViewKyc ? getAdminUserKycSessions(user.id).catch(() => []) : Promise.resolve([]),
      canViewAml ? getAdminUserAmlScreenings(user.id).catch(() => []) : Promise.resolve([]),
      canViewBids
        ? getAdminUserBids(user.id, { limit: 50, offset: 0 }).catch(() => ({
            rows: [],
            total: 0,
          }))
        : Promise.resolve({ rows: [], total: 0 }),
      canViewSof ? getAdminUserSourceOfFunds(user.id).catch(() => []) : Promise.resolve([]),
    ]);

    const legalEntities = organisations.map((organisation) => organisation.entity);

    const [lifetimeSpend, submissionsCount] = await Promise.all([
      canViewFinance ? Promise.resolve(sumCapturedPayments(payments)) : Promise.resolve(0),
      sumSubmissionTotalsForSellers(legalEntities.map((entity) => entity.id)),
    ]);

    const amlScreeningBySessionId = Object.fromEntries(
      amlScreenings.map((screening) => [screening.providerSessionId, screening]),
    );

    const vmInput: BuildInput = {
      user,
      legalEntities,
      amlScreenings,
      canViewAml,
      canViewEmailDelivery,
    };

    return {
      user,
      linkedArtists,
      payments,
      wonLots,
      legalEntities,
      kycSessions,
      amlScreenings,
      canViewAml,
      canViewSof,
      sofCases,
      canViewFinance,
      canViewBids,
      canViewKyc,
      canManageRoles,
      canModerate,
      emailChange: emailChangeAccessFor(sessionUser),
      canWriteArtists,
      bids: bidsResult.rows,
      bidsTotal: bidsResult.total,
      lifetimeSpend,
      submissionsCount,
      amlScreeningBySessionId,
      attentionItems: buildUserAttentionItems(vmInput),
      summaryMetrics: buildClientSummaryMetrics({
        lifetimeSpend,
        lotsWon: wonLots.length,
        submissionsCount,
        memberSinceIso: user.createdAt,
      }),
      legalEntitiesForActions: organisations.map(({ entity, role }) => ({
        id: entity.id,
        displayName: entity.displayName,
        role,
      })),
    };
  },
);
