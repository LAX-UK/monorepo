import type { IdentityDatabase } from "@auction/identity-db";
import { hashPassword } from "@better-auth/utils/password";
import { DrizzleRpLogoutRepository } from "../infrastructure/drizzle-backchannel-logout.adapters.js";
import { DrizzleIdentityCredentialRepository } from "../infrastructure/drizzle-identity-credential-repository.js";
import { createDrizzleIdentityEventPublisher } from "../infrastructure/drizzle-identity-event-publisher.js";
import { AccountPasswordResetCommand } from "../infrastructure/reset-account-passwords.js";
import { BackchannelLogoutRevocationCoordinator } from "../services/backchannel-logout-revocation.service.js";
import { createPasswordResetSessionRevoker } from "./create-password-reset-session-revoker.js";

/**
 * Wires the password reset command to the issuer's own pieces: its credential repository, the
 * session revoker it uses after a password reset, the back-channel logout queue and the identity
 * event outbox. The identity workers then deliver the logouts to every app.
 */
export function createAccountPasswordResetCommand(
  db: IdentityDatabase,
): AccountPasswordResetCommand {
  const logout = new BackchannelLogoutRevocationCoordinator(new DrizzleRpLogoutRepository(db));
  return new AccountPasswordResetCommand({
    db,
    credentials: new DrizzleIdentityCredentialRepository(db),
    endSignIns: createPasswordResetSessionRevoker({
      db,
      logout,
      identityEventPublisher: createDrizzleIdentityEventPublisher(db),
    }),
    hashPassword,
  });
}
