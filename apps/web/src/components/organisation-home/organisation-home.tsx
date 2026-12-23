import { DashboardPage } from "@/components/dashboard/dashboard-page";
import { DashboardPageHeader } from "@/components/dashboard/primitives/dashboard-page-header";
import { SetMobileShellTitle } from "@/components/layout/set-mobile-shell-title";
import { OrganisationRecoveryPanel } from "@/components/organisations/organisation-recovery-panel";
import { OrganisationStateBanner } from "@/components/organisations/organisation-state-banner";
import type { LoadedOrganisationHome } from "@/lib/organisation-home/load-organisation-home.server";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { DashboardEyebrow } from "@auction/ui/lax/dashboard-eyebrow";
import { Info, Plus } from "lucide-react";
import Link from "next/link";
import { HomeActivity } from "./home-activity";
import { HomeAtAGlance } from "./home-at-a-glance";
import { HomeConsignmentStages } from "./home-consignment-stages";
import { HomeFiguresUnavailable } from "./home-figures-unavailable";
import { HomeFirstRun } from "./home-first-run";
import { HomeFirstSteps } from "./home-first-steps";
import { HomeNeedsYou } from "./home-needs-you";
import { HomeNotices } from "./home-notices";
import { HomePair } from "./home-pair";
import { HomeRoleGuide } from "./home-role-guide";
import { HomeShortcuts } from "./home-shortcuts";
import { HomeUpcomingSales } from "./home-upcoming-sales";
import { WelcomeCard } from "./welcome-card";

/**
 * An organisation's Home, the same frame for every member, each section shown only when the role
 * has something in it. First steps or "Needs you" come first (from the one reader), then the
 * figures at a glance, then two pairs on desktop: upcoming sales beside recent activity, and works
 * by stage beside shortcuts. One column on phones. There are no charts or trends. The title has
 * today's London date above it; `now` is taken once per request by the page (never in this file)
 * so the server and the browser cannot disagree about the day.
 */
export function OrganisationHome({ home, now }: { home: LoadedOrganisationHome; now: Date }) {
  const { view } = home;
  const notices = home.listLimitNotice
    ? [...view.notices, { key: "list-limit", text: home.listLimitNotice, href: null }]
    : view.notices;
  const dashboard = view.dashboard;
  const firstRun = dashboard?.firstRun ?? null;
  const payoutsPending = view.firstSteps?.steps.some(
    (step) => step.id === "payouts" && step.state !== "done",
  );
  // With first steps on the page, an empty "Needs you" would only say "nothing" beside them.
  const showNeedsYou =
    view.needsYouFailed ||
    (view.needsYou !== null && !(view.firstSteps && view.needsYou.length === 0));
  const main = dashboard && !firstRun;
  const sales =
    main && dashboard.upcomingSales.length > 0 ? (
      <HomeUpcomingSales sales={dashboard.upcomingSales} seeAllHref={dashboard.upcomingSalesHref} />
    ) : null;
  const activity =
    view.activity.length > 0 ? (
      <HomeActivity activity={view.activity} seeAllHref={view.seeAllHref} />
    ) : null;
  const stages =
    main && dashboard.stages ? <HomeConsignmentStages stages={dashboard.stages} /> : null;
  const shortcuts = view.shortcuts.length > 0 ? <HomeShortcuts shortcuts={view.shortcuts} /> : null;

  return (
    <DashboardPage className="space-y-0 md:space-y-0">
      <SetMobileShellTitle title="Home" />
      <DashboardPageHeader
        eyebrow={<DashboardEyebrow date={now} />}
        title="Home"
        description={home.description}
        className="mb-6 lg:mb-8"
        actions={
          home.sellHref ? (
            <ButtonLink
              variant="secondary"
              icon={<Plus aria-hidden />}
              className="h-11 w-full sm:h-lax-control-md sm:w-auto"
              href={home.sellHref}
              Link={Link}
            >
              Sell a work
            </ButtonLink>
          ) : null
        }
      />
      <div className="space-y-8 lg:space-y-10">
        {home.welcome ? (
          <WelcomeCard welcome={home.welcome} organisationName={home.organisationName} />
        ) : null}
        {view.banner ? (
          <OrganisationStateBanner
            banner={view.banner}
            personal={home.recovery?.personal ?? null}
          />
        ) : null}
        {home.recovery ? (
          <OrganisationRecoveryPanel view={home.recovery} showPersonal={!view.banner} />
        ) : null}
        {home.authority ? (
          <p className="flex items-start gap-2 text-lax-14 text-lax-muted">
            <Info className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            {home.authority}
          </p>
        ) : null}
        {view.firstSteps ? <HomeFirstSteps firstSteps={view.firstSteps} /> : null}
        {showNeedsYou ? (
          <HomeNeedsYou rows={view.needsYou ?? []} failed={view.needsYouFailed} notices={notices} />
        ) : (
          <HomeNotices notices={notices} />
        )}
        {dashboard === null ? <HomeFiguresUnavailable /> : null}
        {firstRun ? (
          <HomeFirstRun
            firstRun={firstRun}
            organisationName={home.organisationName}
            payoutsPending={payoutsPending ?? false}
            offerSales={home.biddingOpen}
          />
        ) : null}
        {main ? <HomeAtAGlance tiles={dashboard.tiles} /> : null}
        <HomePair wide={sales} narrow={activity} />
        <HomePair wide={stages} narrow={shortcuts} />
        <HomeRoleGuide question={home.roleQuestion} explanation={home.roleExplanation} />
      </div>
    </DashboardPage>
  );
}
