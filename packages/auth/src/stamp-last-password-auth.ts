import type { SessionStampStore } from "./ports/session-stamp-store.js";
import { readResponseSessionToken } from "./session-cookie.js";

/** Reads `Set-Cookie` from a Better Auth sign-in response and stamps `last_password_auth_at`. */
export async function stampLastPasswordAuthFromSignInResponse(
  store: SessionStampStore,
  res: Response,
): Promise<void> {
  const token = readResponseSessionToken(res);
  if (!token) return;
  await store.stampPasswordAuth(token, new Date());
}

/** Records successful TOTP/backup-code completion against the exact new browser session. */
export async function stampMfaCompletedFromResponse(
  store: SessionStampStore,
  res: Response,
): Promise<void> {
  const token = readResponseSessionToken(res);
  if (!token) return;
  await store.stampMfaCompleted(token, new Date());
}

/**
 * Records a completed social/OAuth callback. It says how the session started and nothing more: a
 * social sign-in never counts as two-step verification.
 */
export async function stampSocialAuthFromResponse(
  store: SessionStampStore,
  res: Response,
): Promise<void> {
  const token = readResponseSessionToken(res);
  if (!token) return;
  await store.stampSocialAuth(token, new Date());
}

/**
 * Records a completed passkey sign-in against the exact new browser session: the device checked
 * the person, so it counts as two-step verification, which no other sign-in method does.
 */
export async function stampPasskeyAuthFromResponse(
  store: SessionStampStore,
  res: Response,
): Promise<void> {
  const token = readResponseSessionToken(res);
  if (!token) return;
  await store.stampPasskeyAuth(token, new Date());
}
