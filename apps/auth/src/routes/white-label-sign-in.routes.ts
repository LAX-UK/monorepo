import { Hono, type MiddlewareHandler } from "hono";
import type { BrowserSignOutService } from "../services/browser-sign-out.service.js";
import { signOutRequest } from "./rp-initiated-logout.routes.js";

/** Paths the auction platform calls on the issuer, with the trailing slash it sends. */
const AUTHORISE_PATHS = ["/account/authorise/", "/account/authorise"];
const LOGOUT_PATHS = ["/account/logout/", "/account/logout"];

/** The Bid page that checks the request, signs the token and asks for missing details. */
const BID_CONTINUE_PATH = "/auctions-sign-in";

const FORWARDED_PARAMS = ["tenantId", "redirectUrl", "returnUrl"] as const;
const MAX_PARAM_LENGTH = 2048;
const SAME_SITE_FETCH = new Set(["same-origin", "same-site"]);
const INVALID_REQUEST_TEXT =
  "This sign-in link isn't valid. Go back to LAX Auctions and try again.";

type CurrentSession = { subjectId: string; sessionId: string };

export type WhiteLabelSignInRouteOptions = {
  /** Bid's web origin; authorise forwards there. */
  webOrigin: string;
  /** Hosts a sign-out may return to: the white-label site and the platform's identity host. */
  logoutHosts: ReadonlySet<string>;
  rateLimit: MiddlewareHandler;
  authHandler(request: Request): Promise<Response>;
  /** The issuer's own sign-out URL, from configuration. */
  signOutUrl: string;
  currentSession(headers: Headers): Promise<CurrentSession | null>;
  signOut: Pick<BrowserSignOutService, "end">;
};

function allowedLogoutUrl(raw: string | undefined, hosts: ReadonlySet<string>): URL | null {
  if (!raw || raw.length > MAX_PARAM_LENGTH) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    return hosts.has(url.hostname.toLowerCase()) ? url : null;
  } catch {
    return null;
  }
}

/**
 * A sign-out is only honoured from the issuer's own site family (the white-label site is on
 * lax.bid). Browsers without Fetch Metadata must name an allowed host as referrer.
 */
function isFromAllowedSite(request: Request, hosts: ReadonlySet<string>): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return SAME_SITE_FETCH.has(site);
  const referer = request.headers.get("referer");
  if (!referer) return false;
  try {
    return hosts.has(new URL(referer).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * LAX Auctions (white-label) sign-in on the issuer. Authorise only hands the request to Bid,
 * which owns the bidder's details and signs the token; logout ends this browser's sign-in the
 * same way a product sign-out does, then returns to the site.
 */
export function createWhiteLabelSignInRoutes(options: WhiteLabelSignInRouteOptions): Hono {
  const app = new Hono();
  const noStore: MiddlewareHandler = async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
    c.header("Referrer-Policy", "no-referrer");
  };

  for (const path of AUTHORISE_PATHS) {
    app.get(path, options.rateLimit, noStore, (c) => {
      const forwarded = new URLSearchParams();
      for (const key of FORWARDED_PARAMS) {
        const value = c.req.query(key);
        if (!value || value.length > MAX_PARAM_LENGTH) return c.text(INVALID_REQUEST_TEXT, 400);
        forwarded.set(key, value);
      }
      return c.redirect(`${options.webOrigin}${BID_CONTINUE_PATH}?${forwarded.toString()}`, 302);
    });
  }

  // A plain GET, as the platform's sign-out redirect requires. The same-site check and the
  // return-address check keep it from being a sign-out button for any other site.
  for (const path of LOGOUT_PATHS) {
    app.get(path, options.rateLimit, noStore, async (c) => {
      const target = allowedLogoutUrl(c.req.query("redirectUrl"), options.logoutHosts);
      if (!target || !isFromAllowedSite(c.req.raw, options.logoutHosts)) {
        return c.text(INVALID_REQUEST_TEXT, 400);
      }
      const current = await options.currentSession(c.req.raw.headers);
      if (!current) return c.redirect(target.toString(), 302);
      const ended = await options.signOut.end(current, () =>
        options.authHandler(signOutRequest(c.req.raw, options.signOutUrl)),
      );
      if (!ended.ok) return c.text("We couldn't sign you out. Try again.", 502);
      for (const cookie of ended.headers.getSetCookie()) {
        c.header("Set-Cookie", cookie, { append: true });
      }
      return c.redirect(target.toString(), 302);
    });
  }

  return app;
}
