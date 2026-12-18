import { assertCookieNamePrefix } from "@auction/identity-contracts/cookie-names";
import * as Sentry from "@sentry/nextjs";

export async function register() {
  // Fail at start-up on an invalid cookie name prefix rather than on the first cookie.
  assertCookieNamePrefix({ browser: true });
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./sentry.server.config.js");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("./sentry.edge.config.js");
  }
}

export const onRequestError = Sentry.captureRequestError;
