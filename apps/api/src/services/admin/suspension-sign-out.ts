import { captureBackgroundError } from "@auction/observability";
import { recordSuspensionSignOutFailure } from "../../middleware/metrics.js";
import type { ISessionTerminator } from "../interfaces/session-terminator.js";

/** How many people a bulk suspension signs out at once. */
const CONCURRENCY = 5;

/**
 * Signs suspended people out. It runs after the suspension has committed and never throws: a
 * person who could not be signed out stays suspended (every request is still refused) and is
 * reported for staff to follow up. Returns the sign-ins ended for each person who was reached.
 */
export async function signOutSuspended(
  sessions: ISessionTerminator,
  userIds: readonly string[],
): Promise<Map<string, number>> {
  const ended = new Map<string, number>();
  for (let start = 0; start < userIds.length; start += CONCURRENCY) {
    await Promise.all(
      userIds.slice(start, start + CONCURRENCY).map(async (userId) => {
        try {
          ended.set(userId, await sessions.revokeAllForUser(userId));
        } catch (error) {
          recordSuspensionSignOutFailure();
          console.error("suspension_sign_out_failed", { userId });
          captureBackgroundError("suspension-sign-out", error, { extra: { userId } });
        }
      }),
    );
  }
  return ended;
}
