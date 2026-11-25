import type { SessionStampStore } from "./ports/session-stamp-store.js";

function readSessionToken(res: Response): string | null {
  const cookies =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie().join(",")
      : (res.headers.get("set-cookie") ?? "");
  if (!cookies) return null;
  const m = /(?:^|,)(?:\s*)(?:__Secure-)?better-auth\.session_token=([^;,]+)/.exec(cookies);
  if (!m?.[1]) return null;
  let token: string;
  try {
    token = decodeURIComponent(m[1].trim());
  } catch {
    token = m[1].trim();
  }
  if (!token) return null;
  return unsignedSessionToken(token);
}

/**
 * The cookie carries `<token>.<signature>`; the session row stores only the token. A token never
 * contains a dot (Better Auth generates it from letters and digits), so everything from the first
 * dot on is the signature. Stamping with the signed value would match no row at all.
 */
function unsignedSessionToken(cookieValue: string): string | null {
  const [token] = cookieValue.split(".", 1);
  return token ? token : null;
}

/** Reads `Set-Cookie` from a Better Auth sign-in response and stamps `last_password_auth_at`. */
export async function stampLastPasswordAuthFromSignInResponse(
  store: SessionStampStore,
  res: Response,
): Promise<void> {
  const token = readSessionToken(res);
  if (!token) return;
  await store.stampPasswordAuth(token, new Date());
}

/** Records successful TOTP/backup-code completion against the exact new browser session. */
export async function stampMfaCompletedFromResponse(
  store: SessionStampStore,
  res: Response,
): Promise<void> {
  const token = readSessionToken(res);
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
  const token = readSessionToken(res);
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
  const token = readSessionToken(res);
  if (!token) return;
  await store.stampPasskeyAuth(token, new Date());
}
