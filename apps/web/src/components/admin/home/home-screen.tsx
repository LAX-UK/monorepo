import { homeGreeting } from "@/lib/admin/home/home-greeting";
import { getHomeModel } from "@/lib/admin/home/home-model.server";
import { type HomeSearchParams, parseHomeUrlState } from "@/lib/admin/home/home-url-state";
import { requireAdminCapability } from "@/lib/auth/require-admin-capability";
import { ADMIN_HOME_ACCESS } from "@/lib/navigation/staff-nav-access";
import { PageHeader, StaffButtonLink } from "@auction/staff-ui";
import { NO_STAFF_ROLES } from "@auction/types";
import { DashboardEyebrow } from "@auction/ui/lax/dashboard-eyebrow";
import { StatusBadge } from "@auction/ui/lax/status-badge";
import Link from "next/link";
import { HomeBlocks } from "./home-blocks";

/** The page's description in search and sharing; the header itself carries the greeting. */
export const HOME_DESCRIPTION = "The house at a glance, then the work waiting on you.";

/**
 * Home: the header first (the greeting, the day above it), then each block of the model streaming in on its own. Who sees which
 * block, in what order, with which action, is the model's decision (permissions, never role
 * names); the URL's period and departments are read in one place, `parseHomeUrlState`.
 */
export async function HomeScreen({ searchParams }: { searchParams: HomeSearchParams }) {
  const now = new Date();
  const user = await requireAdminCapability(ADMIN_HOME_ACCESS, "/admin");
  const model = getHomeModel(
    { staffRoles: user.staffRoles ?? NO_STAFF_ROLES },
    parseHomeUrlState(searchParams),
  );
  const action = model.headerAction;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <DashboardEyebrow date={now} />
        <PageHeader
          title={homeGreeting(now, user.name)}
          {...(model.viewOnly
            ? { status: <StatusBadge tone="neutral">View only</StatusBadge> }
            : {})}
          {...(action
            ? {
                primaryAction: (
                  <StaffButtonLink variant="primary" href={action.href} Link={Link}>
                    {action.label}
                  </StaffButtonLink>
                ),
              }
            : {})}
        />
      </div>
      <HomeBlocks model={model} now={now} />
    </div>
  );
}
