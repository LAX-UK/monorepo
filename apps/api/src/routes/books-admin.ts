import type { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "../lib/z-validator.js";
import type { RequireRecentStaffAuth } from "../middleware/require-recent-staff-auth.js";
import type {
  AdminFinanceRouteServices,
  BooksConnectFailureCode,
} from "../services/interfaces/admin-routes/admin-finance-routes.js";

const consentQuerySchema = z.object({
  organizationId: z.string().trim().min(1).max(32),
  entity: z.string().trim().min(1).max(64),
});

const completeBodySchema = z.object({
  state: z.string().min(1).max(256),
  code: z.string().min(1).max(2048),
});

const disconnectBodySchema = z.object({
  organizationId: z.string().trim().min(1).max(32),
});

/** 400 for a request that cannot be honoured (the person's 403 is reserved for permission). */
function statusFor(code: BooksConnectFailureCode): 400 | 503 {
  switch (code) {
    case "not_configured":
    case "zoho_unavailable":
    case "store_unavailable":
      return 503;
    default:
      return 400;
  }
}

/**
 * Finance › Accounting's Books connection. Answers carry a fixed code and never anything Zoho
 * sent, a token, the `code` or the `state`. The consent link asks for a recent sign-in here (like
 * Xero's); completing and disconnecting are in the step-up list, so the gate asks for it.
 */
export function attachBooksAdminRoutes(
  r: Hono<{ Variables: { userId?: string; userRole?: string } }>,
  admin: Pick<AdminFinanceRouteServices, "books">,
  requireStepUp: RequireRecentStaffAuth,
): void {
  const books = admin.books;

  r.get("/finance/integrations/books/status", async (c) => {
    return c.json({ data: await books.getStatus() });
  });

  r.get(
    "/finance/integrations/books/oauth/consent-url",
    requireStepUp,
    zValidator("query", consentQuerySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const built = await books.buildConsentUrl({ userId, ...c.req.valid("query") });
      if (!built.ok) return c.json({ error: built.code }, statusFor(built.code));
      return c.json({ data: { url: built.url } });
    },
  );

  r.post(
    "/finance/integrations/books/oauth/complete",
    zValidator("json", completeBodySchema),
    async (c) => {
      const userId = c.get("userId") as string;
      const result = await books.completeOAuth({ userId, ...c.req.valid("json") });
      if (!result.ok) return c.json({ error: result.code }, statusFor(result.code));
      return c.json({
        ok: true,
        data: { organizationId: result.organizationId, organizationName: result.organizationName },
      });
    },
  );

  r.post(
    "/finance/integrations/books/disconnect",
    zValidator("json", disconnectBodySchema),
    async (c) => {
      const result = await books.disconnect(c.req.valid("json"));
      if (!result.ok) return c.json({ error: result.code }, statusFor(result.code));
      return c.json({ ok: true });
    },
  );
}
