import { assertCookieNamePrefix } from "@auction/identity-contracts/cookie-names";
import { assertClientIpTokenConfigured } from "./src/lib/http/client-ip-token-config";
import { captureWebRequestError } from "./src/lib/observability/capture-request-error";

export async function register() {
  // Fail at start-up on an invalid cookie name prefix rather than on the first cookie.
  assertCookieNamePrefix({ browser: true });
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Fail at start-up, not with every bidder sharing one API rate limit.
    assertClientIpTokenConfigured();
    await import("./sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config");
  }
}

export const onRequestError = captureWebRequestError;
