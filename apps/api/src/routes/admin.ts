import type { StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import type { ContainerAdminPlatformRoutesSlice } from "../container.js";
import { createAdminIdempotency } from "../middleware/admin-idempotency.js";
import { createDangerousStaffActionGate } from "../middleware/dangerous-staff-action-gate.js";
import { createRequireAuth } from "../middleware/require-auth.js";
import {
  requireAdminShell,
  requireFinanceAccess,
  requirePlatformShell,
  requireSaleroomOperate,
} from "../middleware/require-capability.js";
import { createRequireRecentStaffAuth } from "../middleware/require-recent-staff-auth.js";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { attachAdminInvitationRoutes } from "./admin-invitations.js";
import { attachAdminLegalEntityLifecycleRoutes } from "./admin-legal-entity-lifecycle.js";
import { attachAdminMarketingEventsRoutes } from "./admin-marketing-events.js";
import { createAdminOnsiteEventRoutes } from "./admin-onsite-events.js";
import { attachAdminQueuesRoutes } from "./admin-queues.js";
import { attachAdminStripeConnectRoutes } from "./admin-stripe-connect.routes.js";
import type { AdminHono, AdminStaffMutationGuards } from "./admin/_shared.js";
import {
  attachAdminAccountingNoStore,
  attachAdminAccountingRoutes,
} from "./admin/accounting.routes.js";
import { attachAdminAtgRoutes } from "./admin/atg.routes.js";
import { attachAdminAuditRoutes } from "./admin/audit.routes.js";
import { attachAdminBankRefundRoutes } from "./admin/bank-refunds.routes.js";
import { attachAdminBidCeilingRoutes } from "./admin/bid-ceilings.routes.js";
import { attachAdminCatalogRoutes } from "./admin/catalog.routes.js";
import { attachAdminCollectionDeskRoutes } from "./admin/collection-desk.routes.js";
import {
  attachAdminCollectionPlacesRoutes,
  attachAdminCollectionSettingsRoutes,
} from "./admin/collection-settings.routes.js";
import { attachAdminCollectionStorageRoutes } from "./admin/collection-storage.routes.js";
import { attachAdminComplianceRoutes } from "./admin/compliance.routes.js";
import { attachAdminConditionReportsRoutes } from "./admin/condition-reports.routes.js";
import { attachAdminDataRequestsRoutes } from "./admin/data-requests.routes.js";
import { attachAdminDeliveriesRoutes } from "./admin/deliveries.routes.js";
import { attachAdminDeliveryOpsRoutes } from "./admin/delivery-ops.routes.js";
import { attachAdminDisputeDeskRoutes } from "./admin/dispute-desk.routes.js";
import { attachAdminEmailRoutes } from "./admin/email.routes.js";
import { attachAdminEnquiryQuarantineRoutes } from "./admin/enquiry-quarantine.routes.js";
import { attachAdminFailedJobsRoutes } from "./admin/failed-jobs.routes.js";
import { attachAdminFinanceRoutes } from "./admin/finance.routes.js";
import { attachAdminHomeMetricsRoutes } from "./admin/home-metrics.routes.js";
import { attachAdminHomeSummaryRoutes } from "./admin/home-summary.routes.js";
import { attachAdminImpersonationRoutes } from "./admin/impersonation.routes.js";
import { attachAdminLegalEntityBuyerAgentRoutes } from "./admin/legal-entity-buyer-agents.routes.js";
import { attachAdminLotFulfilmentRoutes } from "./admin/lot-fulfilment.routes.js";
import { attachAdminLotLaxArtReturnRoutes } from "./admin/lot-lax-art-return.routes.js";
import { attachAdminLotsCatalogRoutes } from "./admin/lots-catalog.routes.js";
import { attachAdminLotsRoutes } from "./admin/lots.routes.js";
import { attachAdminMarketingEnquiryRoutes } from "./admin/marketing-enquiries.routes.js";
import {
  attachAdminFinanceIssueRoutes,
  attachAdminOpsDashboardRoutes,
} from "./admin/ops-dashboard.routes.js";
import { attachAdminAttentionRoutes, attachAdminOpsRoutes } from "./admin/ops.routes.js";
import { attachAdminPageCoverRoutes } from "./admin/page-covers.routes.js";
import {
  attachAdminPaymentsListRoutes,
  attachAdminPaymentsManualReviewRoutes,
} from "./admin/payments.routes.js";
import { attachAdminPersonEmailDeliveryRoutes } from "./admin/person-email-delivery.routes.js";
import { attachAdminPrivateSaleDealRoutes } from "./admin/private-sale-deals.routes.js";
import { attachAdminPurchaseProblemRoutes } from "./admin/purchase-problems.routes.js";
import { attachAdminQrCodesRoutes } from "./admin/qr-codes.routes.js";
import { attachAdminReofferRoutes } from "./admin/reoffers.routes.js";
import { attachAdminSaleCoverRoutes } from "./admin/sale-cover.routes.js";
import { attachAdminSaleRegistrationsRoutes } from "./admin/sale-registrations.routes.js";
import { attachAdminSaleroomSessionRoutes } from "./admin/saleroom-session.routes.js";
import { attachAdminSaleroomRoutes } from "./admin/saleroom.routes.js";
import { attachAdminSavedViewRoutes } from "./admin/saved-views.routes.js";
import { attachAdminSecurityRoutes } from "./admin/security.routes.js";
import { attachAdminStaffAccessRoutes } from "./admin/staff-access.routes.js";
import { attachAdminStaffEmailChangeRoutes } from "./admin/staff-email-change.routes.js";
import {
  attachAdminLaxAdminRolesRoutes,
  attachAdminStaffRolesRoutes,
} from "./admin/staff-roles.routes.js";
import { attachAdminTwoFactorResetRoutes } from "./admin/two-factor-reset.routes.js";
import { attachAdminUnlinkedOriginalsRoutes } from "./admin/unlinked-originals.routes.js";
import {
  attachAdminUsersDirectoryRoutes,
  attachAdminUsersManagementRoutes,
} from "./admin/users.routes.js";
import { createAdminTelephoneBookingRoutes } from "./telephone-bookings/index.js";

export function createAdminRoutes(
  container: ContainerAdminPlatformRoutesSlice,
  authenticator: IAuthenticator,
) {
  const requireAuth = createRequireAuth(authenticator, {
    isSuspended: (id) => container.admin.requestLifecycle.isSuspended(id),
  });

  const r = new Hono<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>();
  r.use("*", requireAuth);

  const guards: AdminStaffMutationGuards = {
    requireStepUp: createRequireRecentStaffAuth(container.admin.stepUp),
    idempotent: (scope) => createAdminIdempotency(container.admin.idempotencyStore, scope),
  };

  // One gate for every dangerous staff action in the registry (middleware/dangerous-staff-actions).
  // It is mounted before the platform shell on purpose: it lets anyone who is not staff with
  // platform or finance access straight through, so the shell answers them with forbidden and
  // Identity is never called. Keep that skip if this moves.
  r.use("*", createDangerousStaffActionGate(guards.requireStepUp));

  const platform: AdminHono = new Hono();
  platform.use("*", requirePlatformShell);
  platform.use(
    "*",
    createMiddleware<{
      Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
    }>(async (c, next) => {
      await container.admin.requestLifecycle.reconcileAdminRequestCookie({
        actorUserId: c.get("userId") as string,
        cookieHeader: c.req.header("Cookie"),
      });
      await next();
    }),
  );

  attachAdminOpsRoutes(platform, container);
  attachAdminQrCodesRoutes(platform, container);
  attachAdminOpsDashboardRoutes(platform, container);
  attachAdminConditionReportsRoutes(platform, container);
  attachAdminSaleRegistrationsRoutes(platform, container);
  attachAdminSaleCoverRoutes(platform, container.admin.saleCover);
  attachAdminPageCoverRoutes(platform, container.admin.pageCovers);
  attachAdminSaleroomRoutes(platform, container, guards);

  // Hono merges a sub-app's handlers into the parent router, so `subApp.use("*", mw)`
  // registered after the sub-app's routes never guards them and instead gates every
  // platform route registered after the mount. Guards must be path-scoped and
  // registered before the routes they protect.
  platform.use("/telephone-bookings", requireSaleroomOperate);
  platform.use("/telephone-bookings/*", requireSaleroomOperate);
  platform.use("/sales/:saleId/telephone-bookings", requireSaleroomOperate);
  platform.use("/sales/:saleId/telephone-bookings/*", requireSaleroomOperate);
  platform.route("/", createAdminTelephoneBookingRoutes(container));

  platform.use("/event-rsvps", requireSaleroomOperate);
  platform.use("/event-rsvps/*", requireSaleroomOperate);
  platform.route("/event-rsvps", createAdminOnsiteEventRoutes(container));

  attachAdminSaleroomSessionRoutes(platform, container);
  attachAdminLotFulfilmentRoutes(platform, container, guards);
  attachAdminDeliveriesRoutes(platform, container, guards);
  attachAdminLotsCatalogRoutes(platform, container);
  attachAdminAttentionRoutes(platform, container);
  attachAdminLotsRoutes(platform, container, guards);
  attachAdminReofferRoutes(platform, container, guards);
  attachAdminLotLaxArtReturnRoutes(platform, container);
  attachAdminUnlinkedOriginalsRoutes(platform, container);
  attachAdminAuditRoutes(platform, container);
  attachAdminCatalogRoutes(platform, container);
  attachAdminEmailRoutes(platform, container);
  attachAdminPersonEmailDeliveryRoutes(platform, container);
  attachAdminUsersDirectoryRoutes(platform, container, guards);
  attachAdminComplianceRoutes(platform, container);
  attachAdminUsersManagementRoutes(platform, container, guards);
  attachAdminImpersonationRoutes(platform, container, guards);
  attachAdminSecurityRoutes(platform, container.admin.staffTwoFactorPolicy);
  attachAdminStaffAccessRoutes(platform, container.admin.staffAccess);
  attachAdminStaffRolesRoutes(platform, container.admin.staffRoles, guards);
  attachAdminLaxAdminRolesRoutes(platform, container.admin.laxAdminRoles, guards);
  attachAdminTwoFactorResetRoutes(platform, container.admin.twoFactorReset, guards);
  attachAdminStaffEmailChangeRoutes(platform, container.admin.staffEmailChange, guards);

  attachAdminLegalEntityLifecycleRoutes(platform, container.admin.legalEntityLifecycle, guards);
  attachAdminLegalEntityBuyerAgentRoutes(platform, container.admin.buyerAgentAuthorisations);

  if (container.admin.stripeConnect) {
    attachAdminStripeConnectRoutes(platform, container.admin.stripeConnect);
  }

  attachAdminAtgRoutes(platform, container.admin.atg);

  attachAdminInvitationRoutes(platform, container.admin.invitations);

  attachAdminMarketingEventsRoutes(platform, container);

  attachAdminQueuesRoutes(platform, container);

  attachAdminDeliveryOpsRoutes(platform, container);

  attachAdminDataRequestsRoutes(platform, container);

  attachAdminCollectionSettingsRoutes(platform, container);
  attachAdminBidCeilingRoutes(platform, container);
  attachAdminCollectionDeskRoutes(platform, container, guards);

  attachAdminMarketingEnquiryRoutes(platform, container);
  attachAdminEnquiryQuarantineRoutes(platform, container);

  attachAdminPurchaseProblemRoutes(platform, container);

  // Finance-shell routes must stay reachable for finance, who fails
  // `requirePlatformShell`. Guards are path-scoped (not `use("*")`) so they don't
  // leak onto platform paths once this sub-app is merged into the parent router.
  const finance: AdminHono = new Hono();
  // First, so even the finance gate's refusal of an Accounting request is never cached.
  attachAdminAccountingNoStore(finance);
  finance.use("/finance/*", requireFinanceAccess);
  finance.use("/metrics/finance-issues", requireFinanceAccess);
  finance.use("/payments/:id/xero-sync", requireFinanceAccess);
  finance.use("/integrations/xero/*", requireFinanceAccess);

  // Saved list views: any staff member keeps their own views for the lists they can open (the
  // service checks each list), including finance-only staff who fail the platform shell.
  finance.use("/saved-views", requireAdminShell);
  finance.use("/saved-views/*", requireAdminShell);
  attachAdminSavedViewRoutes(finance, container.admin.savedViews);

  // Payments are a finance screen: finance fails the platform shell, so these mount here.
  // Each route carries its own capability guard.
  attachAdminPaymentsListRoutes(finance, container);
  attachAdminPaymentsManualReviewRoutes(finance, container, guards);
  attachAdminFinanceIssueRoutes(finance, container);
  // The numbers behind Home: everyone who opens Home, finance staff included.
  attachAdminHomeMetricsRoutes(finance, container);
  attachAdminHomeSummaryRoutes(finance, container);
  attachAdminFinanceRoutes(finance, container, guards);
  attachAdminDisputeDeskRoutes(finance, container, guards);
  attachAdminAccountingRoutes(finance, container, guards);
  // Bank refunds are a finance screen; each route carries its own capability guard.
  attachAdminBankRefundRoutes(finance, container, guards);

  // Private sale deals are worked by sales and finance alike, so like payments they mount here:
  // each route carries its own capability guard and the platform shell is not required.
  attachAdminPrivateSaleDealRoutes(finance, container, guards);

  // Collections: Finance sets a place's storage terms on its Storage tab, so the list of places
  // and the storage routes mount here; each route carries its own capability guard.
  attachAdminCollectionPlacesRoutes(finance, container);
  attachAdminCollectionStorageRoutes(finance, container);

  // Failed jobs is shared with finance, who handles the Xero deliveries; each route and the
  // service narrow it to the sources the person's roles cover.
  attachAdminFailedJobsRoutes(finance, container);

  // Mount finance first: its routes terminate the chain before platform's
  // `use("*", requirePlatformShell)` wildcard can 403 finance.
  r.route("/", finance);
  r.route("/", platform);

  return r;
}
