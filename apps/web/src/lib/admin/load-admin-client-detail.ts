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
import {
  type ClientLaxAuctionsView,
  buildClientLaxAuctionsView,
} from "@/lib/admin/people/client-lax-auctions.vm";
import { type EmailChangeAccess, emailChangeAccessFor } from "@/lib/admin/staff-email-change";
import {
  type AdminKycSessionRow,
  type AdminPaymentRow,
  type AdminUserBidRow,
  getAdminArtistsByOwnerUserId,
  getAdminLaxAuctionsRecording,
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
  LEGAL_ENTITY_BROWSE_ACCESS,
  USERS_DIRECTORY_ACCESS,
  USER_MODERATION_ACCESS,
  USER_ROLE_MANAGEMENT_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import {
  type ArtistProfile,
  type LegalEntity,
  type LegalEntityMemberRole,
  type Lot,
  type UserRole,
  mayModerateStaffAccounts,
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
  canModerateStaff: boolean;
  emailChange: EmailChangeAccess;
  canWriteArtists: boolean;
  bids: AdminUserBidRow[];
  bidsTotal: number;
  lifetimeSpend: number;
  submissionsCount: number;
  amlScreeningBySessionId: Record<string, AdminAmlScreeningRow>;
  attentionItems: UserAttentionItem[];
  summaryMetrics: AdminUserSummaryMetrics;
  legalEntitiesForActions: {
    id: string;
    displayName: string;
    role: LegalEntityMemberRole | null;
  }[];
  /** False when the viewer cannot browse organisations: the lists are empty, not the client's. */
  canViewOrganisations: boolean;
  /** The LAX Auctions line and side panel section; hidden until recording has started. */
  laxAuctions: ClientLaxAuctionsView;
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
    const canViewOrganisations =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, LEGAL_ENTITY_BROWSE_ACCESS);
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
    const canModerateStaff = mayModerateStaffAccounts(actorStaff);
    const canViewEmailDelivery =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, EMAIL_DELIVERY_READ_ACCESS);
    const canWriteArtists =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, ARTIST_WRITE_ACCESS);

    const canViewLaxAuctions =
      sessionUser != null && userHasAccessTo(actorRole, actorStaff, USERS_DIRECTORY_ACCESS);

    const [
      linkedArtists,
      payments,
      wonLots,
      organisations,
      kycSessions,
      amlScreenings,
      bidsResult,
      sofCases,
      laxAuctionsRecording,
    ] = await Promise.all([
      getAdminArtistsByOwnerUserId(user.id).catch(() => []),
      canViewFinance ? getAdminPaymentsForUser(user.id).catch(() => []) : Promise.resolve([]),
      getAdminLotsWonByUser(user.id).catch(() => []),
      canViewOrganisations
        ? getAdminOrganisationsForUser(user.id).catch(() => [])
        : Promise.resolve([]),
      canViewKyc ? getAdminUserKycSessions(user.id).catch(() => []) : Promise.resolve([]),
      canViewAml ? getAdminUserAmlScreenings(user.id).catch(() => []) : Promise.resolve([]),
      canViewBids
        ? getAdminUserBids(user.id, { limit: 50, offset: 0 }).catch(() => ({
            rows: [],
            total: 0,
          }))
        : Promise.resolve({ rows: [], total: 0 }),
      canViewSof ? getAdminUserSourceOfFunds(user.id).catch(() => []) : Promise.resolve([]),
      // Unreadable is not "not started": the section stays hidden rather than claim either.
      canViewLaxAuctions ? getAdminLaxAuctionsRecording().catch(() => null) : Promise.resolve(null),
    ]);

    const legalEntities = organisations.map((organisation) => organisation.entity);
    // Submissions and readiness concern the organisations the person set up to sell through,
    // not every one they are only a viewer or finance member of.
    const createdEntities = legalEntities.filter((entity) => entity.createdByUserId === user.id);

    const [lifetimeSpend, submissionsCount] = await Promise.all([
      canViewFinance ? Promise.resolve(sumCapturedPayments(payments)) : Promise.resolve(0),
      sumSubmissionTotalsForSellers(createdEntities.map((entity) => entity.id)),
    ]);

    const amlScreeningBySessionId = Object.fromEntries(
      amlScreenings.map((screening) => [screening.providerSessionId, screening]),
    );

    const vmInput: BuildInput = {
      user,
      legalEntities: createdEntities,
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
      canModerateStaff,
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
      canViewOrganisations,
      laxAuctions: buildClientLaxAuctionsView({
        canView: canViewLaxAuctions,
        isStaff: false,
        recording: laxAuctionsRecording,
        joinedAt: user.laxAuctionsJoinedAt,
        firstSignedInAt: user.laxAuctionsFirstSignedInAt,
        lastSignedInAt: user.laxAuctionsLastSignedInAt,
      }),
      legalEntitiesForActions: organisations.map(({ entity, role }) => ({
        id: entity.id,
        displayName: entity.displayName,
        role,
      })),
    };
  },
);
