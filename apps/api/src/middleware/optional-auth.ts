import { hasSessionCredential } from "@auction/auth/session-credential";
import type { StaffRoles } from "@auction/types";
import { createMiddleware } from "hono/factory";
import type { IAuthenticator } from "../services/interfaces/authenticator.js";
import { replaceableRejection } from "./auth-rejection.js";
import { hasBidScope, requiredBidScope } from "./bid-scope-policy.js";

/**
 * Sets user context when an exact-audience Bearer is present; otherwise continues anonymously.
 * A Bearer that was sent but is replaceable (signing key rotated out, expired) is answered 401
 * with that code instead, so the caller can swap the token rather than silently lose the
 * signed-in view. Any other failed credential stays anonymous.
 *
 * A token acts as the person only with the scope `requireAuth` would demand for the method:
 * `bid.read` for a read, `bid.write` for a write. A narrower token (for example one LAX Account holds for the portfolio) is a valid credential but
 * not for these routes, so the request is served anonymously, never as the full user.
 */
export function createOptionalAuth(authenticator: IAuthenticator) {
  return createMiddleware<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>(async (c, next) => {
    if (!hasSessionCredential(c.req.raw.headers)) {
      await next();
      return;
    }
    const user = await authenticator.getSessionUser(c.req.raw.headers);
    if (user && hasBidScope(user.scopes ?? [], requiredBidScope(c.req.method))) {
      c.set("userId", user.id);
      c.set("userRole", user.role);
      c.set("userStaffRoles", user.staffRoles);
    } else if (!user) {
      const reason = await replaceableRejection(authenticator, c.req.raw.headers);
      if (reason) return c.json({ error: "Unauthorized", code: reason }, 401);
    }
    await next();
  });
}
