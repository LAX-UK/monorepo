import {
  AUCTIONS_SIGN_IN_AUTHORISE_PATH,
  AUCTIONS_SIGN_IN_LOGOUT_PATH,
} from "@auction/identity-contracts";
import { Hono, type MiddlewareHandler } from "hono";
import type { WhiteLabelSignInService } from "../services/white-label-sign-in/white-label-sign-in.service.js";

type Log = {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
};

const UNAVAILABLE_TEXT = "LAX Auctions sign-in isn't available just now. Try again in a moment.";
const SIGN_OUT_FAILED_TEXT = "We couldn't sign you out. Try again.";

function withAndWithoutSlash(path: string): string[] {
  return [path, path.replace(/\/$/, "")];
}

export type WhiteLabelSignInRouteOptions = {
  service: Pick<WhiteLabelSignInService, "authorise" | "logout">;
  rateLimit: MiddlewareHandler;
  log: Log;
  /** Where a refused request is sent: a page that explains it and links back to LAX Auctions. */
  invalidLinkUrl: string;
};

/**
 * HTTP for the white-label site's authorise and logout redirects. Responses are redirects with
 * no body, never cached, never sent with a referrer (the token rides in the redirect URL).
 * Logs carry the step, the subject and cause codes; never the token, the secret or an email.
 */
export function createWhiteLabelSignInRoutes(options: WhiteLabelSignInRouteOptions): Hono {
  const { service, log } = options;
  const app = new Hono();
  // Per route: this app is mounted at the root, so a "*" middleware would reach every route.
  const noStore: MiddlewareHandler = async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
  };

  for (const path of withAndWithoutSlash(AUCTIONS_SIGN_IN_AUTHORISE_PATH)) {
    app.get(path, options.rateLimit, noStore, async (c) => {
      const outcome = await service.authorise(c.req.query(), c.req.raw.headers);
      if (outcome.kind === "rejected") {
        log.warn({ reason: outcome.reason }, "white_label_authorise_rejected");
        return c.redirect(options.invalidLinkUrl, 302);
      }
      if (outcome.kind === "unavailable") {
        log.warn(
          { cause: outcome.cause, ...(outcome.status ? { status: outcome.status } : {}) },
          "white_label_authorise_bidder_unavailable",
        );
        return c.text(UNAVAILABLE_TEXT, 503);
      }
      log.info({ step: outcome.step, subjectId: outcome.subjectId }, "white_label_authorise");
      return c.redirect(outcome.location, 302);
    });
  }

  // GET, as the platform's spec requires for its sign-out redirect.
  for (const path of withAndWithoutSlash(AUCTIONS_SIGN_IN_LOGOUT_PATH)) {
    app.get(path, options.rateLimit, noStore, async (c) => {
      const outcome = await service.logout(c.req.query(), c.req.raw.headers);
      if (outcome.kind === "rejected") {
        log.warn({}, "white_label_logout_rejected");
        return c.redirect(options.invalidLinkUrl, 302);
      }
      if (outcome.kind === "failed") {
        log.warn({}, "white_label_logout_failed");
        return c.text(SIGN_OUT_FAILED_TEXT, 502);
      }
      for (const cookie of outcome.setCookies) c.header("Set-Cookie", cookie, { append: true });
      log.info({}, "white_label_logout");
      return c.redirect(outcome.location, 302);
    });
  }

  return app;
}
