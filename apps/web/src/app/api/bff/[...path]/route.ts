import { TokenExchangeFailedError, fetchBidApiAsSession } from "@/lib/bff/bid-api-session.server";
import { bffConfig } from "@/lib/bff/config.server";
import {
  APPROVED_PROXY_METHODS,
  UNSAFE_PROXY_METHODS,
  isApprovedProxyPath,
  isPublicSaleReadPath,
  sanitizedProxyRequestHeaders,
  sanitizedProxyResponseHeaders,
  scopesForProxyMethod,
} from "@/lib/bff/proxy-policy";
import { readBidSessionId } from "@/lib/bff/session-cookie.server";
import { BidBffSessionRequiredError } from "@/lib/bff/token-service.server";
import { applyApiSecurityHeaders } from "@/lib/http/security-headers";
import { resolveVisitorIp } from "@/lib/http/visitor-ip";
import { visitorIpHeadersFor } from "@/lib/http/visitor-ip.server";
import { type NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function withHeaders(headers: Headers, extra: Record<string, string>): Headers {
  for (const [name, value] of Object.entries(extra)) headers.set(name, value);
  return headers;
}

/** The proxy's own JSON replies carry the same API security headers as proxied responses. */
function jsonReply(body: { error: string }, status: number): NextResponse {
  const response = NextResponse.json(body, { status });
  applyApiSecurityHeaders(response.headers);
  return response;
}

/**
 * The proxy's settings, or `null` when the server is misconfigured. The caller answers that with
 * the proxy's own 500, so the reply still carries the API security headers.
 */
function proxyConfig(): ReturnType<typeof bffConfig> | null {
  try {
    return bffConfig();
  } catch (error) {
    console.error("Bid BFF proxy configuration is invalid", error);
    return null;
  }
}

type RouteContext = { params: Promise<{ path: string[] }> };

async function proxy(request: NextRequest, context: RouteContext): Promise<Response> {
  const method = request.method.toUpperCase();
  const { path } = await context.params;
  if (!APPROVED_PROXY_METHODS.has(method) || !isApprovedProxyPath(path)) {
    return jsonReply({ error: "not_found" }, 404);
  }
  const config = proxyConfig();
  if (!config) return jsonReply({ error: "proxy_unavailable" }, 500);
  if (UNSAFE_PROXY_METHODS.has(method)) {
    const origin = request.headers.get("origin");
    const fetchSite = request.headers.get("sec-fetch-site");
    if (origin !== config.publicOrigin || (fetchSite && fetchSite !== "same-origin")) {
      return jsonReply({ error: "csrf_rejected" }, 403);
    }
  }
  // The server clock is public: no session, so no token exchange to skew the round trip.
  const isServerTime = path.length === 1 && path[0] === "time";
  const sessionId = isServerTime ? null : readBidSessionId(request);

  const target = new URL(`/${path.map(encodeURIComponent).join("/")}`, config.apiBaseUrl);
  target.search = request.nextUrl.search;
  // Every call reaches the API from this server, so without the visitor's own address (sent with
  // the shared token the API checks) all visitors would share one rate-limit bucket per path.
  const forwardedAddress = visitorIpHeadersFor(resolveVisitorIp(request.headers));
  const send = (body: Buffer<ArrayBuffer> | undefined, asSessionId: string | null) =>
    // The body is buffered once, so the one retry on a replaceable token sends the same bytes.
    fetchBidApiAsSession({
      sessionId: asSessionId,
      scopes: scopesForProxyMethod(method),
      input: target,
      init: (bearer) => ({
        method,
        headers: withHeaders(
          sanitizedProxyRequestHeaders(request.headers, bearer),
          forwardedAddress,
        ),
        ...(body ? { body } : {}),
        redirect: "manual",
        cache: "no-store",
      }),
    });
  try {
    // Read inside the try: a body that cannot be read gets the proxy's own reply and headers.
    const body =
      method === "GET" || method === "HEAD" ? undefined : Buffer.from(await request.arrayBuffer());
    let result: Awaited<ReturnType<typeof send>>;
    try {
      result = await send(body, sessionId);
    } catch (error) {
      // Public sale pages read saleroom status and lots without signing in.
      const signedOut =
        error instanceof TokenExchangeFailedError &&
        error.cause instanceof BidBffSessionRequiredError;
      if (!signedOut || !isPublicSaleReadPath(method, path)) throw error;
      result = await send(body, null);
    }
    const { response: upstream } = result;
    const headers = sanitizedProxyResponseHeaders(upstream.headers);
    // API responses get their own policy: same-origin framing only (staff document preview).
    applyApiSecurityHeaders(headers);
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });
  } catch (error) {
    if (error instanceof TokenExchangeFailedError) {
      return error.cause instanceof BidBffSessionRequiredError
        ? jsonReply({ error: "session_required" }, 401)
        : jsonReply({ error: "identity_unavailable" }, 503);
    }
    return jsonReply({ error: "api_unavailable" }, 502);
  }
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
