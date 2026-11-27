import { Hono, type MiddlewareHandler } from "hono";
import {
  ATG_SSO_AUTHORISE_PATH,
  ATG_SSO_LOGOUT_PATH,
  type AtgSsoConfig,
  invalidLinkUrl,
} from "./config.js";
import type { AtgSsoService } from "./sso-service.js";

type SsoLog = {
  info(obj: Record<string, unknown>, msg: string): void;
  warn(obj: Record<string, unknown>, msg: string): void;
};

function paths(path: string): string[] {
  return [path, path.replace(/\/$/, "")];
}

/**
 * Browser routes the white-label site sends people to. Responses are redirects with no body,
 * never cached and never sent with a referrer (the token rides in the redirect URL).
 */
export type AtgSsoRouteDeps = {
  service: AtgSsoService;
  rateLimit: MiddlewareHandler;
  log: SsoLog;
  /** Where a refused request is sent: a page that explains it and links back to LAX Auctions. */
  invalidLinkUrl: string;
};

/** Mounts the routes only when the feature is configured; otherwise they stay 404. */
export function mountAtgSsoRoutes(
  app: Hono,
  config: AtgSsoConfig | null,
  build: (config: AtgSsoConfig) => Omit<AtgSsoRouteDeps, "invalidLinkUrl">,
): void {
  if (!config) return;
  app.route("/", createAtgSsoRoutes({ ...build(config), invalidLinkUrl: invalidLinkUrl(config) }));
}

export function createAtgSsoRoutes(deps: AtgSsoRouteDeps): Hono {
  const { service, log } = deps;
  const app = new Hono();

  // Scoped per route: this app is mounted at the root, so a "*" middleware would leak onto
  // every other auth route.
  const noStore: MiddlewareHandler = async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
  };

  for (const path of paths(ATG_SSO_AUTHORISE_PATH)) {
    app.get(path, deps.rateLimit, noStore, async (c) => {
      const outcome = await service.authorise(c.req.query(), c.req.raw.headers);
      if (outcome.kind === "rejected") {
        log.warn({ reason: outcome.reason }, "atg_sso_authorise_rejected");
        return c.redirect(deps.invalidLinkUrl, 302);
      }
      log.info({ step: outcome.step, userId: outcome.userId }, "atg_sso_authorise");
      for (const cookie of outcome.setCookies ?? []) {
        c.header("Set-Cookie", cookie, { append: true });
      }
      return c.redirect(outcome.location, 302);
    });
  }

  for (const path of paths(ATG_SSO_LOGOUT_PATH)) {
    app.get(path, deps.rateLimit, noStore, async (c) => {
      const outcome = await service.logout(c.req.query(), c.req.raw.headers);
      if (outcome.kind === "rejected") {
        log.warn({ reason: outcome.reason }, "atg_sso_logout_rejected");
        return c.redirect(deps.invalidLinkUrl, 302);
      }
      for (const cookie of outcome.setCookies) {
        c.header("Set-Cookie", cookie, { append: true });
      }
      log.info({}, "atg_sso_logout");
      return c.redirect(outcome.location, 302);
    });
  }

  return app;
}
