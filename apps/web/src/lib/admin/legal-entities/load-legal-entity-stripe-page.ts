import "server-only";

import { loadAdminLegalEntityDetail } from "@/lib/admin/load-admin-legal-entity-detail";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { PAYOUT_PROCESS_ACCESS } from "@/lib/navigation/staff-nav-access";
import { type UserRole, userHasAccessTo } from "@auction/types";

export type LegalEntityStripePageModel = Pick<
  Awaited<ReturnType<typeof loadAdminLegalEntityDetail>>,
  "entity"
> & {
  /** Whether the signed-in person may sync or create onboarding links (the API needs `payout.process`). */
  canManageConnect: boolean;
};

/** Data/composition boundary for `/admin/legal-entities/[id]/stripe`. */
export async function loadAdminLegalEntityStripePage(
  entityId: string,
): Promise<LegalEntityStripePageModel> {
  const [bundle, user] = await Promise.all([
    loadAdminLegalEntityDetail(entityId),
    getServerSessionUser().catch(() => null),
  ]);
  return {
    entity: bundle.entity,
    canManageConnect:
      user != null &&
      userHasAccessTo(user.role as UserRole, user.staffRoles, PAYOUT_PROCESS_ACCESS),
  };
}
