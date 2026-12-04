import { createHMAC } from "@better-auth/utils/hmac";
import type { createAuthMiddleware } from "better-auth/api";
import { expireCookie } from "better-auth/cookies";
import { generateRandomString } from "better-auth/crypto";

type AuthHookContext = Parameters<Parameters<typeof createAuthMiddleware>[0]>[0];

/** Better Auth's two-step plugin names; the browser cookie and the verification-row prefix. */
export const TRUST_DEVICE_COOKIE_NAME = "trust_device";
export const TRUST_DEVICE_IDENTIFIER_PREFIX = "trust-device-";
/** What "Trust this device for 30 days" promises, counted from the day the code was entered. */
export const TRUST_DEVICE_MAX_AGE_SEC = 30 * 24 * 60 * 60;

/**
 * Sign-ins on a browser the person trusted skip the code. Each use swaps the record's identifier
 * (so a copied cookie stops working) but never moves its end date: trust always ends 30 days after
 * it was granted, however often the browser is used. A record that has run out is deleted when it
 * is presented. Returns true when the browser is trusted for this person and the cookie was
 * re-issued; false otherwise (the caller then asks for the code).
 */
export async function rotateTrustedDevice(
  ctx: AuthHookContext,
  userId: string,
  now: () => Date = () => new Date(),
): Promise<boolean> {
  const attrs = ctx.context.createAuthCookie(TRUST_DEVICE_COOKIE_NAME, {
    maxAge: TRUST_DEVICE_MAX_AGE_SEC,
  });
  const cookieValue = await ctx.getSignedCookie(attrs.name, ctx.context.secret);
  if (!cookieValue) return false;
  const [token, trustIdentifier] = cookieValue.split("!");
  if (!token || !trustIdentifier) {
    expireCookie(ctx, attrs);
    return false;
  }
  const hmac = createHMAC("SHA-256", "base64urlnopad");
  const expected = await hmac.sign(ctx.context.secret, `${userId}!${trustIdentifier}`);
  if (token !== expected) {
    expireCookie(ctx, attrs);
    return false;
  }
  const record = await ctx.context.internalAdapter.findVerificationValue(trustIdentifier);
  if (!record || record.value !== userId) {
    expireCookie(ctx, attrs);
    return false;
  }
  const remainingSec = Math.floor((record.expiresAt.getTime() - now().getTime()) / 1000);
  if (remainingSec <= 0) {
    await ctx.context.internalAdapter.deleteVerificationByIdentifier(trustIdentifier);
    expireCookie(ctx, attrs);
    return false;
  }
  const newIdentifier = `${TRUST_DEVICE_IDENTIFIER_PREFIX}${generateRandomString(32)}`;
  const newToken = await hmac.sign(ctx.context.secret, `${userId}!${newIdentifier}`);
  // The new record is written before the old one is removed, and kept only if the old one was
  // still there to remove. A revocation that lands at any point in between therefore leaves
  // nothing trusted behind, whichever record it found.
  await ctx.context.internalAdapter.createVerificationValue({
    value: userId,
    identifier: newIdentifier,
    expiresAt: record.expiresAt,
  });
  const removed = await ctx.context.adapter.deleteMany({
    model: "verification",
    where: [{ field: "identifier", value: trustIdentifier }],
  });
  if (removed === 0) {
    await ctx.context.internalAdapter.deleteVerificationByIdentifier(newIdentifier);
    expireCookie(ctx, attrs);
    return false;
  }
  const renewed = ctx.context.createAuthCookie(TRUST_DEVICE_COOKIE_NAME, { maxAge: remainingSec });
  await ctx.setSignedCookie(
    renewed.name,
    `${newToken}!${newIdentifier}`,
    ctx.context.secret,
    renewed.attributes,
  );
  return true;
}
