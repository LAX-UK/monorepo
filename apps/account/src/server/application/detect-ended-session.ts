import type { SessionStore } from "../ports/session-store";

/**
 * True when this browser held a signed-in session that has since ended: it still sends the session
 * cookie, but nothing is stored under it. A first visit has no cookie and signing out here clears
 * it. When the store cannot be reached the answer is "no", so sign-in gives no reason.
 */
export async function hasSessionEnded(
  sessions: Pick<SessionStore, "get">,
  sessionId: string | undefined,
): Promise<boolean> {
  if (!sessionId) return false;
  try {
    return (await sessions.get(sessionId)) === null;
  } catch {
    return false;
  }
}
