import { PersonalDashboard } from "@/components/admin/personal-dashboard/personal-dashboard";
import { parseAdminKpiPeriod } from "@/lib/admin/admin-kpi-period";
import { anomalyToneByKpiId } from "@/lib/admin/apply-anomaly-kpi-tones";
import {
  allowedDashboardWidgets,
  greetingActionsFor,
  withoutLaxAuctionsUntilStarted,
} from "@/lib/admin/dashboard-access";
import { getDashboardProfile } from "@/lib/admin/dashboard-profile-registry";
import {
  ADMIN_DASHBOARD_WIDGETS_COOKIE,
  isDashboardWidgetVisible,
  parseDashboardWidgetsCookie,
} from "@/lib/admin/dashboard-widgets.vm";
import {
  dashboardMetrics,
  dashboardMetricsPeriod,
} from "@/lib/admin/dashboard/dashboard-metrics.vm";
import {
  parseWorkArea,
  parseWorkAssignment,
  workAreasFor,
} from "@/lib/admin/dashboard/work-inbox.vm";
import { loadAdminDashboardPage } from "@/lib/admin/load-admin-dashboard-page";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { getAdminLaxAuctionsRecording } from "@/lib/data/http/admin-lax-auctions-summary.server";
import { ADMIN_HOME_ACCESS } from "@/lib/navigation/staff-nav-access";
import type { UserRole } from "@auction/types";
import { cookies } from "next/headers";

export type PersonalDashboardSearchParams = {
  period?: string;
  assignment?: string;
  area?: string;
  item?: string;
};

type PersonalDashboardScreenProps = {
  searchParams: Promise<PersonalDashboardSearchParams>;
  /** Where to send someone who is signed out, or may not open it. */
  returnTo: string;
  /** The page's name, its title. */
  name: string;
  description?: string;
};

/**
 * The inbox, numbers, sale readiness, recent activity and Customise, loaded for the signed-in
 * person. It is the Works screen; Home has its own.
 */
export async function PersonalDashboardScreen({
  searchParams,
  returnTo,
  name,
  description,
}: PersonalDashboardScreenProps) {
  const now = new Date();
  const sp = await searchParams;
  const periodDays = parseAdminKpiPeriod(sp.period);
  const assignment = parseWorkAssignment(sp.assignment);
  // Decided before any data loads: finance staff go to their own overview, without a wasted
  // round of dashboard requests the API would refuse.
  const user = await requireAdminCapability(ADMIN_HOME_ACCESS, returnTo);
  const jar = await cookies();

  const role = (user.role ?? "staff") as UserRole;
  const staffRoles = user.staffRoles;
  const allowedWidgets = allowedDashboardWidgets(
    role,
    staffRoles,
    parseDashboardWidgetsCookie(jar.get(ADMIN_DASHBOARD_WIDGETS_COOKIE)?.value, staffRoles),
  );
  // Nothing LAX Auctions shows before recording starts, Customise included. The light read runs
  // only for people who have the block; if it fails the entry stays and the strip says so.
  const laxAuctionsStarted = allowedWidgets.some((widget) => widget.id === "lax-auctions")
    ? await getAdminLaxAuctionsRecording()
        .then((recording) => recording.recordingStarted)
        .catch(() => true)
    : true;
  const widgets = withoutLaxAuctionsUntilStarted(allowedWidgets, laxAuctionsStarted);
  const greetingVisible = isDashboardWidgetVisible(widgets, "greeting");

  const dashboard = await loadAdminDashboardPage({
    periodDays,
    role,
    staffRoles,
    actorUserId: user.id,
    workAssignment: assignment,
    widgets,
  });
  const workAreas = workAreasFor(getDashboardProfile(staffRoles).queueDomains);
  const area = parseWorkArea(sp.area);
  const recent = dashboard.recentActivity;
  const quick = greetingActionsFor(role, staffRoles).find(
    (action) => action.href !== dashboard.primaryAction.href,
  );
  const quickLink = quick ? { href: quick.href, label: quick.label } : null;

  return (
    <PersonalDashboard
      now={now}
      title={name}
      pageName={name}
      {...(description ? { description } : {})}
      actorUserId={user.id}
      staffRoles={staffRoles}
      widgets={widgets}
      primaryAction={dashboard.primaryAction}
      quickLink={greetingVisible ? quickLink : null}
      loadWarning={dashboard.loadWarning}
      workInbox={dashboard.workInbox}
      inboxQueues={dashboard.inboxQueues}
      dataRequestQueues={dashboard.dataRequestQueues}
      failedJobsQueues={dashboard.failedJobsQueues}
      atgQueues={dashboard.atgQueues}
      workAreas={workAreas}
      area={area === "all" || workAreas.includes(area) ? area : "all"}
      assignment={assignment}
      openItemId={sp.item ?? null}
      periodDays={periodDays}
      metrics={
        dashboard.roleKpis.status === "ready"
          ? dashboardMetrics({
              periodDays,
              tiles: dashboard.roleKpis.data.tiles,
              metrics: dashboard.metrics,
              trends: dashboard.trends,
              bidsPerMinute: dashboard.bidsPerMinute,
              flagged: anomalyToneByKpiId(dashboard.anomalies),
            })
          : []
      }
      metricsPeriod={dashboardMetricsPeriod(periodDays)}
      laxAuctions={dashboard.laxAuctions}
      saleReadiness={dashboard.saleReadiness}
      activeLotIds={dashboard.activeLotIds}
      activity={recent.status === "unavailable" ? [] : recent.data.rows}
      activityUnavailable={recent.status === "unavailable" ? recent.message : null}
    />
  );
}
