import type { IdentityDatabase } from "@auction/identity-db";
import { hashPassword } from "@better-auth/utils/password";
import { createPasswordResetSessionRevoker } from "../container/create-password-reset-session-revoker.js";
import { BackchannelLogoutRevocationCoordinator } from "../services/backchannel-logout-revocation.service.js";
import { DrizzleRpLogoutRepository } from "./drizzle-backchannel-logout.adapters.js";
import { DrizzleIdentityCredentialRepository } from "./drizzle-identity-credential-repository.js";
import { createDrizzleIdentityEventPublisher } from "./drizzle-identity-event-publisher.js";
import { AccountPasswordResetCommand } from "./reset-account-passwords.js";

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
