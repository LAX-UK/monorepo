import { randomUUID } from "node:crypto";
import type {
  BreachedPasswordChecker,
  IdentityEventPublisher,
  ProductSubjectUsageProbe,
} from "@auction/auth";
import type {
  AccountTimeZone,
  AccountTimeZoneChange,
  SocialSignInProvider,
} from "@auction/identity-contracts";
import { hashPassword, verifyPassword } from "@better-auth/utils/password";
import { pendingEmailChangeState } from "../lib/pending-email-change.js";
import { findNewPasswordPolicyViolation } from "../schemas/validate-new-password.js";
import type { BackchannelLogoutService } from "./backchannel-logout.service.js";
import type { IIdentityNotifier } from "./identity-notification.ports.js";
import type {
  IdentityOperationsRepositories,
  IdentitySessionRecord,
  IdentitySubjectRecord,
} from "./identity-operations.ports.js";
import { publishIdentityProfileUpdated } from "./publish-identity-profile-updated.js";
import {
  type PasskeyRow,
  type SignInMethods,
  decideRemovePasskey,
  decideUnlink,
  describeSignInMethods,
} from "./sign-in-method-rules.js";

export type IdentityOperationErrorCode =
  | "already_set"
  | "email_taken"
  | "expired"
  | "invalid_password"
  | "invalid_password_policy"
  | "password_breached"
  | "same_password"
  | "phone_taken"
  | "invalid_expiry"
  | "last_sign_in_method"
  | "not_linked"
  | "no_credential"
  | "no_session"
  | "none_in_progress"
  | "not_orphan"
  | "product_usage_unavailable"
  | "stale_flow"
  | "subject_not_found";

export class IdentityOperationError extends Error {
  constructor(readonly code: IdentityOperationErrorCode) {
    super(code);
    this.name = "IdentityOperationError";
  }
}

export function isCompensatableOrphan(input: {
  createdAt: Date;
  accountProviderIds: readonly string[];
  hasProductProfile: boolean;
  hasExternalLink: boolean;
  now?: number;
}): boolean {
  const ageMs = (input.now ?? Date.now()) - input.createdAt.getTime();
  return (
    ageMs >= 0 &&
    ageMs <= 15 * 60 * 1000 &&
    input.accountProviderIds.length > 0 &&
    input.accountProviderIds.every((providerId) => providerId === "credential") &&
    !input.hasProductProfile &&
    !input.hasExternalLink
  );
}

export type IdentitySubject = IdentitySubjectRecord;
export type IdentitySession = IdentitySessionRecord;

export class IdentityOperationsService {
  constructor(
    private readonly repositories: IdentityOperationsRepositories,
    private readonly notifier: IIdentityNotifier,
    private readonly productSubjectUsage: ProductSubjectUsageProbe,
    private readonly identityEventPublisher: IdentityEventPublisher,
    private readonly logout?: Pick<
      BackchannelLogoutService,
      "revokeIdentitySessions" | "revokeSubject"
    >,
    private readonly now: () => Date = () => new Date(),
    private readonly breachedPasswordChecker?: BreachedPasswordChecker,
  ) {}

  private async assertPasswordPolicy(password: string): Promise<void> {
    const violation = await findNewPasswordPolicyViolation(password, this.breachedPasswordChecker);
    if (violation) throw new IdentityOperationError(violation);
  }

  readSubject(subjectId: string): Promise<IdentitySubject | null> {
    return this.repositories.subjects.findById(subjectId);
  }

  findSubjectByEmail(email: string): Promise<IdentitySubject | null> {
    return this.repositories.subjects.findByEmail(email);
  }

  /** Whether any LAX account uses this email, whatever its state; nothing else is revealed. */
  async isEmailRegistered(email: string): Promise<boolean> {
    return (await this.findSubjectByEmail(email.trim().toLowerCase())) !== null;
  }

  readSecurityStatus(subjectId: string) {
    return this.repositories.subjects.readSecurityStatus(subjectId);
  }

  async credentialSummary(subjectId: string): Promise<{
    hasPassword: boolean;
    linkedProviders: string[];
  }> {
    const rows = await this.repositories.credentials.listProviders(subjectId);
    return {
      hasPassword: rows.some((row) => row.providerId === "credential" && row.hasPassword),
      linkedProviders: [...new Set(rows.map((row) => row.providerId))],
    };
  }

  async setupPassword(subjectId: string, password: string, sessionToken?: string): Promise<void> {
    await this.assertPasswordPolicy(password);
    const subject = await this.readSubject(subjectId);
    if (!subject) throw new IdentityOperationError("subject_not_found");
    const passwordHash = await hashPassword(password);
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const now = this.now();
      const outcome = await this.repositories.credentials.insertCredential(transaction, {
        id: randomUUID(),
        subjectId,
        passwordHash,
        now,
      });
      if (outcome === "already_set") throw new IdentityOperationError("already_set");
      if (sessionToken) {
        await this.repositories.sessions.stampPasswordAuth(transaction, {
          subjectId,
          sessionToken,
          now,
          stepUp: false,
        });
      }
      await this.identityEventPublisher.publish(
        { type: "user.credential_changed", userId: subjectId, changeType: "create" },
        { transaction },
      );
      await this.repositories.sessions.purgeSubjectSessionsAndTokens(transaction, subjectId);
    });
    await this.logout?.revokeSubject(subjectId);
    await this.notifier.passwordChanged({ subjectId });
  }

  async stepUpStatus(
    subjectId: string,
    sessionToken: string,
  ): Promise<{
    hasCredential: boolean;
    lastPasswordAuthAt: Date | null;
  }> {
    const [credential, currentSession] = await Promise.all([
      this.repositories.credentials.findCredential(subjectId),
      this.repositories.sessions.findStamp(subjectId, sessionToken),
    ]);
    if (!currentSession) throw new IdentityOperationError("no_session");
    return {
      hasCredential: Boolean(credential),
      lastPasswordAuthAt: currentSession.lastPasswordAuthAt,
    };
  }

  async verifyPasswordAndStamp(
    subjectId: string,
    password: string,
    sessionToken: string,
  ): Promise<void> {
    const credential = await this.repositories.credentials.findCredential(subjectId);
    if (!credential?.passwordHash) throw new IdentityOperationError("no_credential");
    if (!(await verifyPassword(credential.passwordHash, password))) {
      throw new IdentityOperationError("invalid_password");
    }
    const updated = await this.repositories.sessions.stampPasswordAuth(null, {
      subjectId,
      sessionToken,
      now: this.now(),
      stepUp: true,
    });
    if (!updated) throw new IdentityOperationError("no_session");
  }

  async changePassword(
    subjectId: string,
    currentPassword: string,
    newPassword: string,
    sessionToken: string,
  ): Promise<void> {
    await this.assertPasswordPolicy(newPassword);
    const credential = await this.repositories.credentials.findCredential(subjectId);
    if (
      !credential?.passwordHash ||
      !(await verifyPassword(credential.passwordHash, currentPassword))
    ) {
      throw new IdentityOperationError("invalid_password");
    }
    const passwordHash = await hashPassword(newPassword);
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const changedAt = this.now();
      await this.repositories.credentials.updatePassword(transaction, {
        credentialId: credential.id,
        subjectId,
        passwordHash,
        now: changedAt,
      });
      await this.repositories.trustedDevices.revokeAll(transaction, subjectId);
      const updated = await this.repositories.sessions.stampPasswordAuth(transaction, {
        subjectId,
        sessionToken,
        now: changedAt,
        stepUp: true,
      });
      if (!updated) throw new IdentityOperationError("no_session");
      await this.identityEventPublisher.publish(
        { type: "user.credential_changed", userId: subjectId, changeType: "update" },
        { transaction },
      );
    });
  }

  /**
   * Changes the password from LAX Account, or sets the first one for an account that only signs
   * in with a social or passkey login. The current password is required whenever there is one;
   * it is ignored when there is none. In one transaction it writes the hash, ends every other
   * sign-in (the one named by `keepSessionId` survives) and records the credential change and
   * each revoked session. Relying-party tokens are ended by the caller once this has committed.
   */
  async changeAccountPassword(
    subjectId: string,
    input: { currentPassword: string | null; newPassword: string; keepSessionId: string },
  ): Promise<{ created: boolean; revokedSessionIds: string[] }> {
    await this.assertPasswordPolicy(input.newPassword);
    const credential = await this.repositories.credentials.findCredential(subjectId);
    const existingHash = credential?.passwordHash ?? null;
    if (existingHash) {
      if (!input.currentPassword || !(await verifyPassword(existingHash, input.currentPassword))) {
        throw new IdentityOperationError("invalid_password");
      }
      if (await verifyPassword(existingHash, input.newPassword)) {
        throw new IdentityOperationError("same_password");
      }
    }
    const passwordHash = await hashPassword(input.newPassword);
    let revokedSessionIds: string[] = [];
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const changedAt = this.now();
      if (credential) {
        await this.repositories.credentials.updatePassword(transaction, {
          credentialId: credential.id,
          subjectId,
          passwordHash,
          now: changedAt,
        });
      } else {
        const outcome = await this.repositories.credentials.insertCredential(transaction, {
          id: randomUUID(),
          subjectId,
          passwordHash,
          now: changedAt,
        });
        // A first password set in parallel won the race; the person can retry as a change.
        if (outcome === "already_set") throw new IdentityOperationError("already_set");
      }
      await this.identityEventPublisher.publish(
        {
          type: "user.credential_changed",
          userId: subjectId,
          changeType: existingHash ? "update" : "create",
        },
        { transaction },
      );
      await this.repositories.trustedDevices.revokeAll(transaction, subjectId);
      revokedSessionIds = await this.repositories.sessions.deleteOtherSessions(
        transaction,
        subjectId,
        input.keepSessionId,
      );
      for (const sessionId of revokedSessionIds) {
        await this.identityEventPublisher.publish(
          { type: "user.session_revoked", userId: subjectId, sessionId },
          { transaction },
        );
      }
    });
    return { created: !existingHash, revokedSessionIds };
  }

  /** The password and linked Google or Apple accounts the person can sign in with. */
  async readSignInMethods(subjectId: string): Promise<SignInMethods> {
    const [accounts, passkeys] = await Promise.all([
      this.repositories.credentials.listSignInAccounts(subjectId),
      this.repositories.credentials.listPasskeys(subjectId),
    ]);
    return describeSignInMethods(accounts, passkeys);
  }

  /**
   * Removes a linked Google or Apple account from LAX Account. The last-method check runs on the
   * locked rows inside the same transaction as the removal, so two removals racing cannot leave
   * the account without a way in. It also ends every other sign-in (`keepSessionId` survives) and
   * records the removal and each ended session. Relying-party tokens are ended by the caller once
   * this has committed.
   */
  async unlinkSocialSignIn(
    subjectId: string,
    provider: SocialSignInProvider,
    keepSessionId: string,
    /**
     * Whether passkeys can sign anyone in here. When they cannot, the passkeys a person holds are
     * not a way in, so they do not stop the last other method from being protected.
     */
    passkeysOffered = true,
  ): Promise<{ revokedSessionIds: string[] }> {
    let revokedSessionIds: string[] = [];
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const rows = await this.repositories.credentials.lockSignInAccounts(transaction, subjectId);
      const passkeys = await this.repositories.credentials.lockPasskeys(transaction, subjectId);
      const decision = decideUnlink(rows, provider, passkeysOffered ? passkeys : 0);
      if (decision !== "allowed") throw new IdentityOperationError(decision);
      await this.repositories.credentials.deleteSocialAccount(transaction, subjectId, provider);
      await this.identityEventPublisher.publish(
        { type: "user.sign_in_method_removed", userId: subjectId, method: provider },
        { transaction },
      );
      await this.repositories.trustedDevices.revokeAll(transaction, subjectId);
      revokedSessionIds = await this.repositories.sessions.deleteOtherSessions(
        transaction,
        subjectId,
        keepSessionId,
      );
      for (const sessionId of revokedSessionIds) {
        await this.identityEventPublisher.publish(
          { type: "user.session_revoked", userId: subjectId, sessionId },
          { transaction },
        );
      }
    });
    return { revokedSessionIds };
  }

  /**
   * Removes one of the person's passkeys. Locks are taken in one order by every writer: the
   * account rows, then the passkey rows, so two removals cannot deadlock and the last-method
   * check counts exactly what will be left. It also ends every other sign-in (`keepSessionId`
   * survives), because whoever else held the account through that passkey, a lost or sold device,
   * must not keep access, and records the removal and each ended session. Relying-party tokens are
   * ended by the caller once this has committed.
   */
  async removePasskey(
    subjectId: string,
    passkeyId: string,
    keepSessionId: string,
    /** As for `unlinkSocialSignIn`: other passkeys count as a way in only while they are offered. */
    passkeysOffered = true,
  ): Promise<{ revokedSessionIds: string[]; name: string | null }> {
    let revokedSessionIds: string[] = [];
    let name: string | null = null;
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const rows = await this.repositories.credentials.lockSignInAccounts(transaction, subjectId);
      const held = await this.repositories.credentials.lockPasskeys(transaction, subjectId);
      const removed = await this.repositories.credentials.deletePasskey(
        transaction,
        subjectId,
        passkeyId,
      );
      if (!removed) throw new IdentityOperationError("not_linked");
      // Throwing here rolls the delete back with the rest of the transaction.
      if (decideRemovePasskey(rows, passkeysOffered ? held : 1) !== "allowed") {
        throw new IdentityOperationError("last_sign_in_method");
      }
      name = removed.name;
      await this.identityEventPublisher.publish(
        { type: "user.sign_in_method_removed", userId: subjectId, method: "passkey" },
        { transaction },
      );
      await this.repositories.trustedDevices.revokeAll(transaction, subjectId);
      revokedSessionIds = await this.repositories.sessions.deleteOtherSessions(
        transaction,
        subjectId,
        keepSessionId,
      );
      for (const sessionId of revokedSessionIds) {
        await this.identityEventPublisher.publish(
          { type: "user.session_revoked", userId: subjectId, sessionId },
          { transaction },
        );
      }
    });
    return { revokedSessionIds, name };
  }

  /** Names one of the person's passkeys; null when the person has none by that id. */
  renamePasskey(subjectId: string, passkeyId: string, name: string): Promise<PasskeyRow | null> {
    return this.repositories.credentials.renamePasskey(subjectId, passkeyId, name);
  }

  listSessions(subjectId: string, currentSessionToken?: string): Promise<IdentitySession[]> {
    return this.repositories.sessions.listForSubject(subjectId, currentSessionToken);
  }

  async resetTwoFactor(subjectId: string): Promise<void> {
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const ok = await this.repositories.subjects.resetTwoFactorEnrollment(
        transaction,
        subjectId,
        this.now(),
      );
      if (!ok) throw new IdentityOperationError("subject_not_found");
      await this.repositories.trustedDevices.revokeAll(transaction, subjectId);
      const deleted = await this.repositories.sessions.deleteAllSessions(transaction, subjectId);
      if (deleted > 0) {
        await this.identityEventPublisher.publish(
          { type: "user.session_revoked", userId: subjectId },
          { transaction },
        );
      }
    });
    // RP sessions (shop-admin, account) can outlive IdP sessions, so always fan out logout.
    await this.logout?.revokeSubject(subjectId);
    // After the reset has committed, so an email failure (which never throws) cannot undo it.
    await this.notifier.twoFactorResetBySupport({ subjectId });
  }

  /**
   * Deletes one session and records the revocation, without telling relying parties. Callers
   * that need the fan-out (revokeSession, or a route that retries it) do that themselves.
   */
  async removeSession(subjectId: string, sessionId: string): Promise<boolean> {
    if (!(await this.repositories.sessions.ownsSession(subjectId, sessionId))) return false;
    let deleted = false;
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      await this.repositories.trustedDevices.revokeAll(transaction, subjectId);
      deleted = await this.repositories.sessions.deleteSession(transaction, subjectId, sessionId);
      if (deleted) {
        await this.identityEventPublisher.publish(
          { type: "user.session_revoked", userId: subjectId, sessionId },
          { transaction },
        );
      }
    });
    return deleted;
  }

  async revokeSession(subjectId: string, sessionId: string): Promise<boolean> {
    const deleted = await this.removeSession(subjectId, sessionId);
    if (deleted) await this.logout?.revokeIdentitySessions([sessionId]);
    return deleted;
  }

  /**
   * Deletes every session of the subject except `keepSessionId` and records one revocation per
   * deleted session, so subscribers never sign out the session that was kept. Relying parties
   * are not told here; see removeSession.
   */
  async removeOtherSessions(subjectId: string, keepSessionId: string): Promise<string[]> {
    let removed: string[] = [];
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      await this.repositories.trustedDevices.revokeAll(transaction, subjectId);
      removed = await this.repositories.sessions.deleteOtherSessions(
        transaction,
        subjectId,
        keepSessionId,
      );
      for (const sessionId of removed) {
        await this.identityEventPublisher.publish(
          { type: "user.session_revoked", userId: subjectId, sessionId },
          { transaction },
        );
      }
    });
    return removed;
  }

  async revokeAllSessions(subjectId: string, exceptSessionToken?: string): Promise<number> {
    let deletedCount = 0;
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      await this.repositories.trustedDevices.revokeAll(transaction, subjectId);
      deletedCount = await this.repositories.sessions.deleteAllSessions(
        transaction,
        subjectId,
        exceptSessionToken,
      );
      if (deletedCount > 0) {
        await this.identityEventPublisher.publish(
          { type: "user.session_revoked", userId: subjectId },
          { transaction },
        );
      }
    });
    // Products' sessions can outlive the sign-in they came from, so ending every sign-in always
    // tells them, even when none is left here.
    if (deletedCount > 0 || !exceptSessionToken) await this.logout?.revokeSubject(subjectId);
    return deletedCount;
  }

  async startEmailChange(subjectId: string, newEmail: string, expiresAt: Date): Promise<void> {
    if (!Number.isFinite(expiresAt.getTime()) || expiresAt.getTime() <= this.now().getTime()) {
      throw new IdentityOperationError("invalid_expiry");
    }
    const normalized = newEmail.trim().toLowerCase();
    const [subject, clash] = await Promise.all([
      this.readSubject(subjectId),
      this.findSubjectByEmail(normalized),
    ]);
    if (!subject) throw new IdentityOperationError("subject_not_found");
    if (clash && clash.id !== subjectId) throw new IdentityOperationError("email_taken");
    const started = await this.repositories.emailChanges.startChange({
      subjectId,
      newEmail: normalized,
      expiresAt,
      now: this.now(),
    });
    // Another person's change to this address is still waiting on its links.
    if (started === "address_pending") throw new IdentityOperationError("email_taken");
  }

  /**
   * Starts a change in which staff have checked who is asking, so only the new inbox has a link
   * to follow. The old inbox counts as confirmed from the start, and the address still switches
   * only once the new one is confirmed.
   */
  async startStaffAssistedEmailChange(
    subjectId: string,
    newEmail: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.startEmailChange(subjectId, newEmail, expiresAt);
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      await this.repositories.emailChanges.markConfirmed(transaction, subjectId, "old", this.now());
    });
  }

  /** Frees addresses held by changes whose links have expired. */
  purgeExpiredEmailChanges(now = this.now()): Promise<number> {
    return this.repositories.emailChanges.clearExpired(now);
  }

  /** The address a change is still waiting on; an expired change counts as none. */
  async pendingEmailChange(subjectId: string): Promise<string | null> {
    const row = await this.repositories.emailChanges.readPending(subjectId);
    if (!row) return null;
    const state = pendingEmailChangeState(row, this.now());
    return state.kind === "waiting" ? state.email : null;
  }

  /**
   * Cancelling also clears an expired change, so a stale row never lingers. It is one conditional
   * update, so a cancel racing the confirmation that applies the change reports that nothing is
   * waiting rather than succeeding after the address has moved.
   */
  async cancelEmailChange(subjectId: string): Promise<void> {
    const cleared = await this.repositories.emailChanges.clearPending(subjectId, this.now());
    if (!cleared) throw new IdentityOperationError("none_in_progress");
  }

  async confirmEmailChange(input: {
    subjectId: string;
    oldEmail: string;
    newEmail: string;
    confirmFor: "old" | "new";
  }): Promise<boolean> {
    let changed = false;
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const row = await this.repositories.emailChanges.loadForConfirmation(
        transaction,
        input.subjectId,
      );
      if (!row) throw new IdentityOperationError("subject_not_found");
      if (row.pendingNewEmail !== input.newEmail || row.email !== input.oldEmail) {
        throw new IdentityOperationError("stale_flow");
      }
      if (row.emailChangeExpiresAt && row.emailChangeExpiresAt.getTime() < this.now().getTime()) {
        throw new IdentityOperationError("expired");
      }
      await this.repositories.emailChanges.markConfirmed(
        transaction,
        input.subjectId,
        input.confirmFor,
        this.now(),
      );
      const fresh = await this.repositories.emailChanges.loadForConfirmation(
        transaction,
        input.subjectId,
      );
      if (!fresh?.emailChangeOldOk || !fresh.emailChangeNewOk || !fresh.pendingNewEmail) return;
      const clash = await this.repositories.emailChanges.findEmailOwner(
        transaction,
        fresh.pendingNewEmail,
        input.subjectId,
      );
      if (clash) throw new IdentityOperationError("email_taken");
      const now = this.now();
      await this.repositories.emailChanges.applyPendingEmail(
        transaction,
        input.subjectId,
        fresh.pendingNewEmail,
        now,
      );
      await this.repositories.sessions.purgeSubjectSessionsAndTokens(transaction, input.subjectId);
      await publishIdentityProfileUpdated(
        this.identityEventPublisher,
        {
          subjectId: input.subjectId,
          email: fresh.pendingNewEmail,
          // Both inboxes followed their link, so the new address is verified.
          emailVerified: true,
          name: fresh.name,
          phone: fresh.phoneNumber,
        },
        { transaction },
      );
      changed = true;
    });
    if (changed) await this.logout?.revokeSubject(input.subjectId);
    return changed;
  }

  async deleteOrphanSubject(subjectId: string): Promise<boolean> {
    const existingSubject = await this.repositories.subjects.findById(subjectId);
    if (!existingSubject) return false;

    let productUsage: {
      hasProductProfile: boolean;
      hasExternalLink: boolean;
    };
    try {
      productUsage = await this.productSubjectUsage.getSubjectUsage(subjectId);
    } catch {
      throw new IdentityOperationError("product_usage_unavailable");
    }

    let deleted = false;
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const subject = await this.repositories.subjects.lockForCompensation(transaction, subjectId);
      if (!subject) return;
      const accountProviderIds = await this.repositories.subjects.listAccountProviders(
        transaction,
        subjectId,
      );
      if (
        !isCompensatableOrphan({
          createdAt: subject.createdAt,
          accountProviderIds,
          hasProductProfile: productUsage.hasProductProfile,
          hasExternalLink: productUsage.hasExternalLink,
          now: this.now().getTime(),
        })
      ) {
        throw new IdentityOperationError("not_orphan");
      }
      await this.identityEventPublisher.publish(
        { type: "user.identity_deleted", userId: subjectId },
        { transaction },
      );
      deleted = await this.repositories.subjects.deleteSubject(transaction, subjectId);
    });
    return deleted;
  }

  readTimeZone(subjectId: string): Promise<AccountTimeZone | null> {
    return this.repositories.subjects.readTimeZone(subjectId);
  }

  /** Saves the person's time zone choice and tells every product in the same transaction. */
  async setTimeZone(subjectId: string, change: AccountTimeZoneChange): Promise<AccountTimeZone> {
    let result: AccountTimeZone | null = null;
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const saved = await this.repositories.subjects.updateTimeZone(
        transaction,
        subjectId,
        change,
        this.now(),
      );
      if (!saved) throw new IdentityOperationError("subject_not_found");
      await publishIdentityProfileUpdated(
        this.identityEventPublisher,
        { subjectId, timeZoneMode: saved.mode, timeZone: saved.zone },
        { transaction },
      );
      result = saved;
    });
    if (!result) throw new IdentityOperationError("subject_not_found");
    return result;
  }

  /**
   * Remembers the zone a device reports, for people who follow their device. Nothing is written
   * (and no event is sent) when the mode is fixed or the zone is already the one stored.
   */
  async reportDeviceZone(subjectId: string, deviceZone: string): Promise<AccountTimeZone | null> {
    let result: AccountTimeZone | null = null;
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const saved = await this.repositories.subjects.updateDeviceZone(
        transaction,
        subjectId,
        deviceZone,
        this.now(),
      );
      if (!saved) return;
      await publishIdentityProfileUpdated(
        this.identityEventPublisher,
        { subjectId, timeZoneMode: saved.mode, timeZone: saved.zone },
        { transaction },
      );
      result = saved;
    });
    return result;
  }

  async updateSubjectProfile(
    subjectId: string,
    patch: { name?: string; image?: string | null },
  ): Promise<void> {
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const updated = await this.repositories.subjects.updateProfile(
        transaction,
        subjectId,
        patch,
        this.now(),
      );
      if (!updated) throw new IdentityOperationError("subject_not_found");
      await publishIdentityProfileUpdated(
        this.identityEventPublisher,
        {
          subjectId: updated.id,
          name: updated.name,
          image: updated.image,
        },
        { transaction },
      );
    });
  }

  /**
   * Records a phone number the person has just proved they hold. The number is contact
   * information only, never a sign-in factor, and one number belongs to one person.
   */
  async setVerifiedPhone(subjectId: string, phone: string): Promise<void> {
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const outcome = await this.repositories.subjects.setVerifiedPhone(
        transaction,
        subjectId,
        phone,
        this.now(),
      );
      if (outcome === "not_found") throw new IdentityOperationError("subject_not_found");
      if (outcome === "phone_taken") throw new IdentityOperationError("phone_taken");
      await publishIdentityProfileUpdated(
        this.identityEventPublisher,
        { subjectId, phone, phoneVerified: true },
        { transaction },
      );
    });
  }

  /**
   * Removes the phone number and its verified flag, and publishes the change with the profile.
   * Resolves to the number that was removed, or null when the person had none.
   */
  async clearPhone(subjectId: string): Promise<string | null> {
    let removed: string | null = null;
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const outcome = await this.repositories.subjects.clearPhone(
        transaction,
        subjectId,
        this.now(),
      );
      if (outcome.status === "not_found") throw new IdentityOperationError("subject_not_found");
      if (outcome.status === "no_phone") return;
      removed = outcome.previous;
      await publishIdentityProfileUpdated(
        this.identityEventPublisher,
        { subjectId, phone: null, phoneVerified: false },
        { transaction },
      );
    });
    return removed;
  }

  /** Starts the deletion grace period and returns when it started. */
  async markDeletionRequested(subjectId: string): Promise<Date> {
    const requestedAt = this.now();
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const updated = await this.repositories.subjects.markDeletionRequested(
        transaction,
        subjectId,
        requestedAt,
      );
      if (!updated) throw new IdentityOperationError("subject_not_found");
      await this.identityEventPublisher.publish(
        { type: "user.deletion_requested", userId: subjectId, requestedAt },
        { producer: "apps/auth", transaction },
      );
    });
    return requestedAt;
  }

  async cancelDeletionRequested(subjectId: string): Promise<void> {
    await this.repositories.unitOfWork.transaction(async (transaction) => {
      const cancelledAt = this.now();
      const updated = await this.repositories.subjects.cancelDeletionRequested(
        transaction,
        subjectId,
        cancelledAt,
      );
      if (!updated) throw new IdentityOperationError("subject_not_found");
      await this.identityEventPublisher.publish(
        { type: "user.deletion_cancelled", userId: subjectId, cancelledAt },
        { producer: "apps/auth", transaction },
      );
    });
  }

  purgeExpiredVerifications(now = new Date(), batchSize = 500): Promise<number> {
    return this.repositories.verifications.purgeExpired(now, batchSize);
  }
}
