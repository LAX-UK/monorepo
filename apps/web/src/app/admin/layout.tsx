import { BidStaffAccessProvider } from "@/components/admin/access/bid-staff-access-provider";
import { AdminExportShellClient } from "@/components/admin/admin-export-shell-client";
import { AdminShellHeaderActions } from "@/components/admin/admin-shell-header-actions";
import { ImpersonationBanner } from "@/components/admin/impersonation-banner";
import { ImpersonationEndWarningListener } from "@/components/admin/impersonation-end-warning-listener";
import { PlatformStaffContextBanners } from "@/components/admin/platform-staff-context-banners";
import { sessionUserToShellRole } from "@/components/layout/app-shell-nav";
import { WelcomeBackToast } from "@/components/marketing/welcome-back-toast";
import { FinanceShell } from "@/components/shell/finance-shell";
import { StaffShell } from "@/components/shell/staff-shell";
import { ToasterPresence } from "@/components/ui/toaster-presence";
import { resolveAdminReturnPath } from "@/lib/admin/admin-return-path.server";
import { buildStaffHeaderAttentionItems } from "@/lib/admin/build-staff-header-attention-items";
import { withInboxNavCount } from "@/lib/admin/consignment-inbox/inbox-nav-count.server";
import { withWorksNavCount } from "@/lib/admin/dashboard/works-nav-count.server";
import { withDataRequestsNavCount } from "@/lib/admin/data-requests/data-requests-nav-count.server";
import { withDeliveriesNavCount } from "@/lib/admin/deliveries/deliveries-nav-count.server";
import { withEnquiriesNavCount } from "@/lib/admin/enquiries/enquiries-nav-count.server";
import { withFailedJobsNavCount } from "@/lib/admin/failed-jobs/failed-jobs-nav-count";
import { loadStaffProducts } from "@/lib/admin/load-staff-products";
import { withPrivateSalesNavCount } from "@/lib/admin/private-sales/private-sales-nav-count.server";
import { withPurchaseProblemsNavCount } from "@/lib/admin/purchase-problems/purchase-problems-nav-count.server";
import type { ActingContext } from "@/lib/auth/capabilities";
import { requireAuthenticatedUser } from "@/lib/auth/guards.server";
import {
  getAdminNavCounts,
  getFinanceAdminNavCounts,
} from "@/lib/data/http/admin-nav-counts.server";
import { EMPTY_ADMIN_NAV_COUNTS } from "@/lib/data/http/admin-nav-counts.types";
import { getAdminArtistStats } from "@/lib/data/http/admin.server";
import { getAdminSubmissionPendingCount } from "@/lib/data/http/submissions.server";
import { findViewAsClientSession } from "@/lib/legal-entity/acting-context.server";
import { PLATFORM_ADMIN_ACCESS } from "@/lib/navigation/staff-nav-access";
import { AdminNuqsAdapter } from "@/lib/nuqs/admin-nuqs-adapter";
import {
  DASHBOARD_DENSITY_COOKIE,
  parseDashboardDensityCookie,
} from "@/lib/preferences/dashboard-density-cookie";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { STAFF_NAV_COOKIE, StaffToaster } from "@auction/staff-ui";
import {
  type UserRole,
  canAccessFinanceAdminRoutes,
  canAccessPlatformAdminRoutes,
  userHasAccessTo,
} from "@auction/types";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";

export async function generateMetadata(): Promise<Metadata> {
  const user = await requireAuthenticatedUser({
    shell: "staff",
    loginNext: await resolveAdminReturnPath(),
  });
  const impersonation = await findViewAsClientSession(user.role, user.staffRoles);
  const base = metadataForPrivate("Admin");
  if (
    !impersonation ||
    !userHasAccessTo(user.role as UserRole, user.staffRoles, PLATFORM_ADMIN_ACCESS)
  ) {
    return {
      ...base,
      title: { default: "Admin", template: "%s · Admin · LAX" },
    };
  }
  const prefix = `[IMPERSONATING ${impersonation.displayName}] `;
  return {
    ...base,
    title: {
      default: `${prefix}Admin`,
      template: `${prefix}%s · Admin · LAX`,
    },
  };
}

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireAuthenticatedUser({
    shell: "staff",
    loginNext: await resolveAdminReturnPath(),
  });
  const impersonation = await findViewAsClientSession(user.role, user.staffRoles);

  let pendingSubmissionCount = 0;
  let pendingArtistCount = 0;
  let navCounts = EMPTY_ADMIN_NAV_COUNTS;
  const staffRoles = user.staffRoles;
  const userRole = user.role as UserRole;
  if (canAccessPlatformAdminRoutes(userRole, staffRoles)) {
    try {
      navCounts = await getAdminNavCounts();
      pendingSubmissionCount = navCounts.submissionsPending;
      pendingArtistCount = navCounts.artistsPending;
    } catch {
      try {
        pendingSubmissionCount = await getAdminSubmissionPendingCount();
      } catch {
        pendingSubmissionCount = 0;
      }
      try {
        const stats = await getAdminArtistStats();
        pendingArtistCount = stats.pendingReview;
      } catch {
        pendingArtistCount = 0;
      }
    }
  } else if (canAccessFinanceAdminRoutes(userRole, staffRoles)) {
    try {
      navCounts = await getFinanceAdminNavCounts();
    } catch {
      navCounts = EMPTY_ADMIN_NAV_COUNTS;
    }
  }

  navCounts = await withInboxNavCount(navCounts, userRole, staffRoles);
  navCounts = await withWorksNavCount(navCounts, userRole, staffRoles);
  navCounts = await withEnquiriesNavCount(navCounts, userRole, staffRoles);
  navCounts = await withPurchaseProblemsNavCount(navCounts, userRole, staffRoles);
  navCounts = await withDeliveriesNavCount(navCounts, userRole, staffRoles);
  navCounts = await withDataRequestsNavCount(navCounts, userRole, staffRoles);
  navCounts = await withPrivateSalesNavCount(navCounts, userRole, staffRoles);
  navCounts = withFailedJobsNavCount(navCounts, userRole, staffRoles);

  const role = sessionUserToShellRole(user);

  const jar = await cookies();
  const cookieDensity = parseDashboardDensityCookie(jar.get(DASHBOARD_DENSITY_COOKIE)?.value);
  const products = await loadStaffProducts();
  const navCollapsed = jar.get(STAFF_NAV_COOKIE)?.value === "collapsed";

  const showImpersonationBanner =
    Boolean(impersonation) &&
    userHasAccessTo(user.role as UserRole, user.staffRoles, PLATFORM_ADMIN_ACCESS);

  const acting: ActingContext = impersonation
    ? {
        kind: "impersonating",
        userId: "staff-session",
        userName: impersonation.displayName,
      }
    : { kind: "self" };

  const headerActionsSlot = (
    <AdminShellHeaderActions
      items={buildStaffHeaderAttentionItems(navCounts, userRole, staffRoles)}
    />
  );

  return (
    <BidStaffAccessProvider platformRole={userRole} staffRoles={staffRoles}>
      <AdminExportShellClient>
        <AdminNuqsAdapter>
          <div
            className={
              showImpersonationBanner ? "pt-[var(--impersonation-banner-height,3.5rem)]" : undefined
            }
          >
            <ImpersonationEndWarningListener />
            <StaffToaster />
            <ToasterPresence />
            {impersonation && showImpersonationBanner ? (
              <ImpersonationBanner
                entityName={impersonation.displayName}
                expiresAtIso={impersonation.expiresAtIso}
              />
            ) : null}
            {role === "finance" ? (
              <FinanceShell
                user={user}
                pendingSubmissionCount={pendingSubmissionCount}
                navCounts={navCounts}
                cookieDensity={cookieDensity}
                acting={acting}
                products={products}
                defaultCollapsed={navCollapsed}
                headerActionsSlot={headerActionsSlot}
                topSlot={<WelcomeBackToast />}
              >
                {children}
              </FinanceShell>
            ) : (
              <StaffShell
                user={user}
                pendingSubmissionCount={pendingSubmissionCount}
                pendingArtistCount={pendingArtistCount}
                navCounts={navCounts}
                cookieDensity={cookieDensity}
                acting={acting}
                products={products}
                defaultCollapsed={navCollapsed}
                headerActionsSlot={headerActionsSlot}
                contextBanner={<PlatformStaffContextBanners />}
                topSlot={<WelcomeBackToast />}
              >
                {children}
              </StaffShell>
            )}
          </div>
        </AdminNuqsAdapter>
      </AdminExportShellClient>
    </BidStaffAccessProvider>
  );
}
