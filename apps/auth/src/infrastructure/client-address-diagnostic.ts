import { timingSafeEqual } from "node:crypto";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Context, Hono } from "hono";
import type { ClientIpResolver } from "./client-ip.js";

/**
 * TEMPORARY diagnostic: reports the address a request arrived from and the headers a proxy
 * added, so the trusted proxy ranges can be set from evidence. Mounted only when
 * CLIENT_ADDRESS_DIAGNOSTIC_TOKEN is set (never in production, see env.ts). Remove with it.
 */
export const CLIENT_ADDRESS_DIAGNOSTIC_PATH = "/__diagnostics/client-address";
export const CLIENT_ADDRESS_DIAGNOSTIC_TOKEN_HEADER = "x-lax-diagnostic-token";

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

export function mountClientAddressDiagnostic(
  app: Hono,
  options: {
    token: string;
    clientIp: ClientIpResolver;
    isTrustedProxy: (address: string) => boolean;
  },
): void {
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
      resolvedClientIp: options.clientIp(c),
      remoteMatchedTrustedRanges: remoteAddress ? options.isTrustedProxy(remoteAddress) : false,
    });
  });
}
