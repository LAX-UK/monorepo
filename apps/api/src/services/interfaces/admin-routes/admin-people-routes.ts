import type { SignInMethodKinds } from "@auction/identity-contracts";
import type {
  AdminActivityEntry,
  AdminUserDetail,
  AdminUserListFilter,
  AdminUserListRow,
} from "@auction/persistence/interfaces";
import type { StaffRoles, UserRole, UserStaffRole } from "@auction/types";
import type { Result } from "neverthrow";
import type { AdminActor } from "../../admin-user.service.js";
import type { AdminInvitationListPage } from "../../admin/admin-invitation-list-query.service.js";
import type { AdminUserListPage } from "../../admin/admin-user-list-query.service.js";
import type { LaxAuctionsSummaryQueryService } from "../../admin/lax-auctions-summary-query.service.js";
import type { CreateInvitationInput, InvitationError } from "../../invitation.service.js";
import type { StripeConnectRequirementEntityRow } from "./admin-finance-routes.js";
import type {
  IAdminLegalEntityBrowseQueryService,
  IAdminOnboardingIssuesQueryService,
} from "./admin-operations-routes.js";

export type AdminImpersonationLookupResult =
  | { ok: true; data: { id: string; displayName: string; status: string } }
  | { ok: false; notFound: true };

export type AdminImpersonationStartResult =
  | {
      ok: true;
      data: {
        actingCookie: string;
        sessionId: string;
        expiresAt: string;
        displayName: string;
      };
    }
  | { ok: false; status: 400; error: "not_impersonation"; message: string }
  | { ok: false; status: 404; error: "not_found" };

export type AdminImpersonationRecordFailedEndResult =
  | { ok: true; alreadyEnded?: boolean }
  | { ok: false; status: 404 | 400; error: string };

export type AdminUserDetailResponse = AdminUserDetail & {
  securityStatusAvailable: boolean;
  /** Null when the issuer could not say which kinds of sign-in method the person has. */
  signInMethodKinds: SignInMethodKinds | null;
};

export interface IAdminImpersonationService {
  lookupForImpersonation(legalEntityId: string): Promise<AdminImpersonationLookupResult>;
  startImpersonation(input: {
    actorUserId: string;
    legalEntityId: string;
    cookieHeader: string | undefined;
  }): Promise<AdminImpersonationStartResult>;
  endImpersonation(input: { actorUserId: string; cookieHeader: string | undefined }): Promise<
    { ok: true } | { ok: false; error: "no_active_impersonation" }
  >;
  recordFailedEnd(input: {
    actorUserId: string;
    sessionId: string;
    legalEntityId: string;
  }): Promise<AdminImpersonationRecordFailedEndResult>;
}

export interface IAdminUserApplicationService {
  getPage(
    actorRole: string,
    actorStaffRoles: StaffRoles | undefined,
    filter: AdminUserListFilter,
  ): Promise<AdminUserListPage>;
  getById(
    actorRole: string,
    actorStaffRoles: StaffRoles | undefined,
    id: string,
  ): Promise<AdminUserDetailResponse | null>;
  getByIds(
    actorRole: string,
    actorStaffRoles: StaffRoles | undefined,
    ids: string[],
  ): Promise<AdminUserListRow[]>;
  setRole(
    actorRole: string,
    actorUserId: string,
    targetUserId: string,
    role: string,
    actorStaffRoles?: StaffRoles | undefined,
    targetStaffRole?: import("@auction/types").UserStaffRole | null,
  ): Promise<{ ok: true } | { ok: false; status: number; message: string }>;
  setStaffRole(
    actorRole: string,
    actorUserId: string,
    targetUserId: string,
    staffRole: import("@auction/types").UserStaffRole | null,
    actorStaffRoles?: StaffRoles | undefined,
  ): Promise<{ ok: true } | { ok: false; status: number; message: string }>;
  suspend(actor: AdminActor, userId: string, reason: string): Promise<void>;
  unsuspend(actor: AdminActor, userId: string): Promise<void>;
  activityFor(
    actorRole: string,
    actorStaffRoles: StaffRoles | undefined,
    userId: string,
    limit: number,
  ): Promise<AdminActivityEntry[]>;
  kycSessionsFor(
    actorRole: string,
    actorStaffRoles: StaffRoles | undefined,
    userId: string,
    limit?: number,
  ): Promise<import("@auction/persistence/interfaces").AdminKycSession[]>;
  bidsFor(
    actorRole: string,
    actorStaffRoles: StaffRoles | undefined,
    userId: string,
    page: { limit: number; offset: number },
  ): Promise<import("@auction/persistence/interfaces").AdminUserBidListResult>;
  bulkSuspendOrUnsuspend(input: {
    actor: AdminActor;
    ids: string[];
    op: "suspend" | "unsuspend";
    reason: string | undefined;
  }): Promise<{ count: number }>;
  updateProfileName(actor: AdminActor, userId: string, name: string): Promise<void>;
}

export interface IAdminInvitationApplicationService {
  create(
    input: CreateInvitationInput,
  ): Promise<Result<{ id: string; expiresAt: Date }, InvitationError>>;
  getPage(
    filters: import("@auction/persistence/interfaces").InvitationAdminListFilters,
    page: import("@auction/persistence/interfaces").InvitationAdminListPage,
  ): Promise<AdminInvitationListPage>;
  revoke(input: { actorUserId: string; invitationId: string }): Promise<
    Result<void, InvitationError>
  >;
  resend(input: {
    actorUserId: string;
    invitationId: string;
  }): Promise<Result<{ expiresAt: Date }, InvitationError>>;
  preview(token: string): Promise<
    Result<
      {
        email: string;
        targetRole: UserRole;
        targetStaffRole: UserStaffRole | null;
        expiresAt: Date;
        entityScoped: boolean;
      },
      InvitationError
    >
  >;
}

export type AdminPeopleRouteServices = {
  impersonation: IAdminImpersonationService;
  users: IAdminUserApplicationService;
  laxAuctionsSummary: Pick<LaxAuctionsSummaryQueryService, "getSummary" | "getRecording">;
  invitations: IAdminInvitationApplicationService;
  legalEntityBrowse: IAdminLegalEntityBrowseQueryService;
  onboardingIssues: IAdminOnboardingIssuesQueryService;
  stripeConnectRequirements: {
    listEntities: () => Promise<StripeConnectRequirementEntityRow[]>;
  };
};
