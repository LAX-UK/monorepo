import {
  accountBidsQuerySchema,
  listMyConditionReportRequestsQuerySchema,
  lotStatesQuerySchema,
} from "@auction/validators";
import { respondUserHttpJson } from "../../lib/user-route-response.js";
import { zValidator } from "../../lib/z-validator.js";
import type { LegalEntityContext } from "../../middleware/require-legal-entity-context.js";
import type { BuyingAccountActor } from "../../services/interfaces/user-routes/user-dashboard-http.js";
import type { UserHono, UserRouteDeps } from "./_shared.js";

export function attachUserDashboardRoutes(r: UserHono, deps: UserRouteDeps): void {
  const { container, requireAuth } = deps;

  r.get(
    "/me/condition-report-requests",
    requireAuth,
    zValidator("query", listMyConditionReportRequestsQuerySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const query = c.req.valid("query");
      const response = await container.userRoutes.dashboardHttp.listConditionReportRequests({
        userId,
        query,
      });
      return respondUserHttpJson(c, response);
    },
  );

  r.get("/me/bids", requireAuth, async (c) => {
    const userId = c.get("userId") as string;
    const response = await container.userRoutes.dashboardHttp.listBids({
      userId,
      viewer: { role: c.get("userRole"), staffRoles: c.get("userStaffRoles") },
    });
    return respondUserHttpJson(c, response);
  });

  r.get("/me/absentee-bids", requireAuth, async (c) => {
    const userId = c.get("userId") as string;
    const response = await container.userRoutes.dashboardHttp.listScheduledMaximums({
      userId,
      viewer: { role: c.get("userRole"), staffRoles: c.get("userStaffRoles") },
    });
    return respondUserHttpJson(c, response);
  });

  /**
   * How the acting account stands on up to 60 lots, for the state lines on cards. Loaded after
   * the page renders, so a short private cache is enough; only lots with a bid appear.
   */
  r.get(
    "/me/lot-states",
    requireAuth,
    container.userRoutes.requireBuyingAccount,
    zValidator("query", lotStatesQuerySchema),
    async (c) => {
      const account = buyingAccountOf(c.get("legalEntityContext"));
      if (!account) return c.json({ error: "insufficient_entity_role" }, 403);
      const { lotIds } = c.req.valid("query");
      const response = await container.userRoutes.lotStatesHttp.list({
        actor: {
          userId: c.get("userId") as string,
          legalEntityId: account.legalEntityId,
          memberRole: account.role,
        },
        lotIds,
      });
      c.header("Cache-Control", "private, max-age=15");
      return respondUserHttpJson(c, response);
    },
  );

  r.get("/me/portfolio", requireAuth, async (c) => {
    const userId = c.get("userId") as string;
    const response = await container.userRoutes.dashboardHttp.listPortfolio({
      userId,
      viewer: { role: c.get("userRole"), staffRoles: c.get("userStaffRoles") },
    });
    return respondUserHttpJson(c, response);
  });

  /**
   * The acting account's buying records (`X-Legal-Entity-Id`): what the member's role follows of
   * the bids placed and the lots won for it. The personal reads above stay the person's own.
   */
  const requireBuyingAccount = container.userRoutes.requireBuyingAccount;

  r.get(
    "/me/account/bids",
    requireAuth,
    requireBuyingAccount,
    zValidator("query", accountBidsQuerySchema),
    async (c) => {
      const account = buyingAccountOf(c.get("legalEntityContext"));
      if (!account) return c.json({ error: "insufficient_entity_role" }, 403);
      const userId = c.get("userId") as string;
      const { saleId } = c.req.valid("query");
      const response = await container.userRoutes.dashboardHttp.listAccountBids({
        userId,
        account,
        ...(saleId ? { saleId } : {}),
        viewer: { role: c.get("userRole"), staffRoles: c.get("userStaffRoles") },
      });
      return respondUserHttpJson(c, response);
    },
  );

  r.get(
    "/me/account/absentee-bids",
    requireAuth,
    requireBuyingAccount,
    zValidator("query", accountBidsQuerySchema),
    async (c) => {
      const account = buyingAccountOf(c.get("legalEntityContext"));
      if (!account) return c.json({ error: "insufficient_entity_role" }, 403);
      const userId = c.get("userId") as string;
      const { saleId } = c.req.valid("query");
      const response = await container.userRoutes.dashboardHttp.listAccountScheduledMaximums({
        userId,
        account,
        ...(saleId ? { saleId } : {}),
        viewer: { role: c.get("userRole"), staffRoles: c.get("userStaffRoles") },
      });
      return respondUserHttpJson(c, response);
    },
  );

  r.get("/me/account/purchases", requireAuth, requireBuyingAccount, async (c) => {
    const account = buyingAccountOf(c.get("legalEntityContext"));
    if (!account) return c.json({ error: "insufficient_entity_role" }, 403);
    const userId = c.get("userId") as string;
    const response = await container.userRoutes.dashboardHttp.listAccountPurchases({
      userId,
      account,
      viewer: { role: c.get("userRole"), staffRoles: c.get("userStaffRoles") },
    });
    return respondUserHttpJson(c, response);
  });

  r.get("/me/account/amounts-owed", requireAuth, requireBuyingAccount, async (c) => {
    const account = buyingAccountOf(c.get("legalEntityContext"));
    if (!account) return c.json({ error: "insufficient_entity_role" }, 403);
    const userId = c.get("userId") as string;
    const response = await container.userRoutes.dashboardHttp.listAmountsOwed({ userId, account });
    return respondUserHttpJson(c, response);
  });
}

function buyingAccountOf(ctx: LegalEntityContext | undefined): BuyingAccountActor | null {
  if (!ctx) return null;
  return {
    legalEntityId: ctx.legalEntityId,
    role: ctx.role,
    isImpersonation: ctx.isImpersonation,
  };
}
