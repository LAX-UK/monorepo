import { buildHomeHref, isCurrentHomeState } from "@/lib/admin/home/home-url-state";
import type { HomeUrlState } from "@/lib/admin/home/home-url-state";
import { cn } from "@auction/staff-ui";
import type { LinkComponent } from "@auction/ui/lax/link";
import { HOME_PERIOD_OPTIONS } from "./home-format";

/**
 * The one period switch for the band and the charts (H9): 7 days, 30 days, 90 days, By sale, as
 * links kept in the URL with `aria-current="page"`. The department is kept when the period changes.
 * Full width on a phone, with 44px targets.
 */
export function HomePeriodSwitch({
  state,
  StateLink,
}: { state: HomeUrlState; StateLink: LinkComponent }) {
  return (
    <nav
      aria-label="Period"
      className="flex min-w-0 items-center gap-0.5 rounded-staff-md bg-staff-sunken p-0.5 max-sm:w-full"
    >
      {HOME_PERIOD_OPTIONS.map((option) => {
        const current = isCurrentHomeState(state, { period: option.period });
        return (
          <StateLink
            key={option.period}
            href={buildHomeHref({ period: option.period, dept: state.dept })}
            {...(current ? { "aria-current": "page" as const } : {})}
            className={cn(
              "inline-flex h-7 shrink-0 items-center justify-center rounded-staff-sm px-3 text-staff-xs font-medium whitespace-nowrap transition-colors outline-none max-sm:h-11 max-sm:flex-1 pointer-coarse:h-11 focus-visible:outline-2 focus-visible:outline-staff-focus focus-visible:outline-solid",
              current
                ? "bg-staff-surface text-staff-fg shadow-[0_0_0_1px_var(--color-staff-line)]"
                : "text-staff-muted hover:bg-staff-hover hover:text-staff-fg",
            )}
          >
            {option.label}
          </StateLink>
        );
      })}
    </nav>
  );
}
