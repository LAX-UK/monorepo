import { type Context, Hono } from "hono";
import type { ContainerEmailRoutesSlice } from "../container.js";
import { verifyUnsubscribeToken } from "../lib/email-unsubscribe-token.js";
import { type AppLogger, createBaseLogger } from "../lib/logger.js";
import {
  EssentialEmailError,
  InvalidUnsubscribeLinkError,
  unsubscribeTokenIsEssential,
} from "../services/email-unsubscribe.service.js";

export function createEmailRoutes(
  container: ContainerEmailRoutesSlice,
  logger: AppLogger = createBaseLogger(container.env),
) {
  const r = new Hono();

  // The page lives on the web host; an older link or a rewritten one lands there with its token.
  // Opening it never changes anything: only the POST below does.
  r.get("/unsubscribe", (c) => {
    const target = new URL("/unsubscribe", container.env.WEB_ORIGIN);
    const token = c.req.query("t");
    if (token) target.searchParams.set("t", token);
    return c.redirect(target.toString(), 303);
  });

  r.get("/unsubscribe/preview", async (c) => {
    const token = c.req.query("t");
    if (!token) return c.json({ ok: false, error: "Missing unsubscribe token" }, 400);
    try {
      const payload = verifyUnsubscribeToken(token, container.env.EMAIL_UNSUBSCRIBE_SECRET);
      const user = await container.userService.getById(payload.userId);
      if (!user) return c.json({ ok: false, error: "User not found" }, 404);
      return c.json({
        ok: true,
        data: {
          scope: payload.scope,
          notificationType: payload.scope === "type" ? payload.notificationType : null,
          email: user.email,
          essential: unsubscribeTokenIsEssential(payload),
        },
      });
    } catch {
      return c.json({ ok: false, error: "Invalid unsubscribe token" }, 400);
    }
  });

  r.post("/unsubscribe", async (c) => {
    const token = await tokenFromRequest(c);
    if (!token) return c.json({ ok: false, error: "Missing unsubscribe token" }, 400);
    try {
      const payload = await container.emailUnsubscribeService.applyToken(token);
      logger.info(
        {
          event: "email_unsubscribed",
          via: c.req.query("via") === "one_click" ? "one_click" : "page",
          scope: payload.scope,
          notification_type: payload.scope === "type" ? payload.notificationType : null,
          user_id: payload.userId,
        },
        "Email preference switched off from a link",
      );
      return c.json({ ok: true });
    } catch (err) {
      if (err instanceof EssentialEmailError) {
        return c.json({ ok: false, error: err.message, essential: true }, 409);
      }
      if (err instanceof InvalidUnsubscribeLinkError) {
        return c.json({ ok: false, error: "Invalid unsubscribe token" }, 400);
      }
      // A store or network failure is the server's, not a bad link: let it answer 5xx so the
      // caller (a mail provider included) retries.
      throw err;
    }
  });

  return r;
}

async function tokenFromRequest(c: Context): Promise<string | null> {
  const queryToken = c.req.query("t");
  if (queryToken) return queryToken;
  const contentType = c.req.header("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = (await c.req.json().catch(() => ({}))) as { t?: unknown; token?: unknown };
    return typeof body.t === "string" ? body.t : typeof body.token === "string" ? body.token : null;
  }
  const body = (await c.req.parseBody().catch(() => ({}))) as Record<string, unknown>;
  const formToken = body.t ?? body.token;
  return typeof formToken === "string" ? formToken : null;
}
