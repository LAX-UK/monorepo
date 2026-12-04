import type { IdentityEventPublisher } from "@auction/auth";
import type { IdentityDatabase } from "@auction/identity-db";
import { session } from "@auction/identity-db/schema";
import { eq } from "drizzle-orm";
import { retireRevokedBrowserMarkers } from "../infrastructure/drizzle-known-device.store.js";
import { revokeTrustedDevices } from "../infrastructure/drizzle-trusted-device.repository.js";
import type { BackchannelLogoutRevoker } from "../services/backchannel-logout-revocation.service.js";

/**
 * Ends every sign-in a person has after their password was reset: deletes their identity
 * sessions, stops trusting their browsers (new-device marks and two-step trust) and records the credential change in one transaction,
 * then revokes their relying-party sessions and queues a back-channel logout to every app.
 */
export function createPasswordResetSessionRevoker(options: {
  db: IdentityDatabase;
  logout: Pick<BackchannelLogoutRevoker, "revokeSubject">;
  identityEventPublisher: IdentityEventPublisher;
}): (userId: string) => Promise<number> {
  return async (userId) => {
    let rows: { id: string; deviceHash: string | null }[] = [];
    await options.db.transaction(async (transaction) => {
      rows = await transaction
        .delete(session)
        .where(eq(session.userId, userId))
        .returning({ id: session.id, deviceHash: session.deviceHash });
      // A reset is the moment to stop trusting every browser that was signed in.
      await retireRevokedBrowserMarkers(transaction, {
        userId,
        deviceHashes: rows.map((row) => row.deviceHash),
        at: new Date(),
      });
      // A browser trusted for two-step verification stops skipping the code as well.
      await revokeTrustedDevices(transaction, userId);
      await options.identityEventPublisher.publish(
        { type: "user.credential_changed", userId, changeType: "update" },
        { transaction },
      );
    });
    await options.logout.revokeSubject(userId);
    return rows.length;
  };
}
