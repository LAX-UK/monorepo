import { timingSafeEqual } from "node:crypto";
import {
  type ClientIpPolicy,
  SERVER_CLIENT_IP_TOKEN_HEADER,
} from "@auction/http-headers/client-ip";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context, Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { clientIpOf } from "./client-ip.js";

/**
 * TEMPORARY diagnostic: reports the address a request arrived from and the headers a proxy
 * added, so the trusted proxy ranges can be set from evidence. Active only when
 * CLIENT_ADDRESS_DIAGNOSTIC_TOKEN is set (never in production, see env.ts). Remove with it.
 */
export const CLIENT_ADDRESS_DIAGNOSTIC_PATH = "/__diagnostics/client-address";
export const CLIENT_ADDRESS_DIAGNOSTIC_TOKEN_HEADER = "x-lax-diagnostic-token";

type DiagnosticLog = { info(fields: Record<string, unknown>, message: string): void };

function tokensMatch(expected: string, presented: string | undefined): boolean {
  if (!presented) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(presented);
  return a.length === b.length && timingSafeEqual(a, b);
}

function remoteAddressOf(context: Context): string | undefined {
  try {
    return getConnInfo(context).remote.address;
  } catch {
    return undefined;
  }
}

/** Must be mounted after the client address middleware. */
export function mountClientAddressDiagnostic(
  app: Hono,
  options: {
    token: string;
    policy: Pick<ClientIpPolicy, "isTrustedProxy">;
    log: DiagnosticLog;
  },
): void {
  // One line per web-server call (the ones that carry the SSR token header): the raw peer address.
  // The token itself is never logged.
  app.use(
    "*",
    createMiddleware(async (c, next) => {
      if (c.req.header(SERVER_CLIENT_IP_TOKEN_HEADER)) {
        options.log.info(
          { remoteAddress: remoteAddressOf(c) ?? null, path: c.req.path },
          "client_address_ssr_call",
        );
      }
      await next();
    }),
  );
  app.get(CLIENT_ADDRESS_DIAGNOSTIC_PATH, (c) => {
    c.header("Cache-Control", "no-store");
    if (!tokensMatch(options.token, c.req.header(CLIENT_ADDRESS_DIAGNOSTIC_TOKEN_HEADER))) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    const remoteAddress = remoteAddressOf(c);
    return c.json({
      remoteAddress: remoteAddress ?? null,
      xForwardedFor: c.req.header("x-forwarded-for") ?? null,
      xRealIp: c.req.header("x-real-ip") ?? null,
      cfConnectingIp: c.req.header("cf-connecting-ip") ?? null,
      doConnectingIp: c.req.header("do-connecting-ip") ?? null,
      resolvedClientIp: clientIpOf(c),
      remoteMatchedTrustedRanges: remoteAddress
        ? options.policy.isTrustedProxy(remoteAddress)
        : false,
    });
  });
}
