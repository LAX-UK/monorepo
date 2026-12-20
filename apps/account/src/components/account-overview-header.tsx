import type { AccountOverviewVm } from "@/server/domain/account-overview.vm";
import { DashboardEyebrow } from "@auction/ui/lax/dashboard-eyebrow";

/** The word to greet someone by: their first name, else whatever the overview shows for them. */
function greetingName(overview: Pick<AccountOverviewVm, "displayName" | "name">): string {
  const first = overview.name?.split(/\s+/).find(Boolean);
  return first ?? overview.displayName;
}

/**
 * Home masthead: today's London date, then the greeting (first name) and email, aligned with the
 * page column. The header already carries the person's avatar, so Home does not repeat it. Without
 * a name the title says only "Welcome"; the date still shows. `now` is taken once per request by
 * the page (never in this file) so the server and browser cannot disagree about the day.
 */
export function AccountOverviewHeader({
  overview,
  now,
}: {
  /** The moment whose London calendar day the masthead shows. */
  now: Date;
  overview: Pick<AccountOverviewVm, "displayName" | "name" | "email">;
}) {
  return (
    <header>
      <div className="flex min-w-0 flex-col gap-1">
        <DashboardEyebrow date={now} />
        <h1 className="font-headline text-lax-32 font-semibold tracking-tight break-words text-on-surface sm:text-lax-40">
          {overview.name ? `Welcome, ${greetingName(overview)}` : "Welcome"}
        </h1>
        {overview.email ? (
          <p className="text-sm break-all text-on-surface-variant">{overview.email}</p>
        ) : null}
      </div>
    </header>
  );
}
