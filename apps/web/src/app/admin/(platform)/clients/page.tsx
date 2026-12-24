import { ClientsStaffList } from "@/components/admin/people/clients-staff-list";
import { AdminFlashNotice } from "@/components/admin/staff/admin-flash-notice";
import { peopleRangeSummary, toClientsStaffRows } from "@/lib/admin/people/clients-staff-list.vm";
import { loadAdminClientsListPage } from "@/lib/admin/people/load-clients-list-page";
import { peopleListQuery, peoplePanelRedirect } from "@/lib/admin/people/people-record-href";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import {
  USERS_DIRECTORY_ACCESS,
  USER_MODERATION_ACCESS,
  USER_ROLE_MANAGEMENT_ACCESS,
} from "@/lib/navigation/staff-nav-access";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { type UserRole, mayModerateStaffAccounts, userHasAccessTo } from "@auction/types";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Clients",
  "Browse collector and seller accounts.",
);

export default async function AdminClientsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireAdminCapability(USERS_DIRECTORY_ACCESS, "/admin/clients");
  const role = user.role as UserRole;
  const staffRoles = user.staffRoles;
  const sp = await searchParams;
  // Rows open the person's page now; an old link to the list's panel opens the page instead.
  const panelRedirect = peoplePanelRedirect("/admin/clients", sp);
  if (panelRedirect) redirect(panelRedirect);
  const { model, rows, summary, total, loadError, pagination, laxAuctions } =
    await loadAdminClientsListPage(sp, {
      canOpenClients: userHasAccessTo(role, staffRoles, USERS_DIRECTORY_ACCESS),
    });

  return (
    <ClientsStaffList
      rows={toClientsStaffRows(rows, peopleListQuery("/admin/clients", sp))}
      search={sp}
      counts={{ total: summary.total, active: summary.active, suspended: summary.suspended }}
      filterChips={model.activeFilterChips.map((chip) => ({
        id: chip.id,
        label: chip.label,
        clearHref: chip.clearHref,
      }))}
      pageSize={model.query.limit}
      pagination={
        rows.length > 0
          ? {
              summary: peopleRangeSummary(model.query.offset, rows.length, total, {
                one: "client",
                other: "clients",
              }),
              prevHref: pagination?.prevHref ?? null,
              nextHref: pagination?.nextHref ?? null,
            }
          : null
      }
      canModerate={userHasAccessTo(role, staffRoles, USER_MODERATION_ACCESS)}
      canModerateStaff={mayModerateStaffAccounts(staffRoles)}
      canManageRoles={userHasAccessTo(role, staffRoles, USER_ROLE_MANAGEMENT_ACCESS)}
      exportFilters={model.exportFilters}
      laxAuctions={laxAuctions}
      loadError={loadError}
      notice={<AdminFlashNotice path="/admin/clients" />}
      filtered={model.hasFilters}
    />
  );
}
