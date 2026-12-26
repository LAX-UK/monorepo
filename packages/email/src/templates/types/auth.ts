import type { EmailProductVars, TemplateDomainSlice } from "./shared.js";

const names = [
  "account-suspended",
  "welcome",
  "verify-email",
  "account-exists",
  "account-setup",
  "account-activation",
  "sign-in-link",
  "reset-password",
  "oauth-account-reset-attempt",
  "password-changed",
  "2fa-enabled",
  "2fa-disabled",
  "2fa-reset-by-support",
  "backup-codes-regenerated",
  "email-changed",
  "phone-verified",
  "phone-removed",
  "sign-in-method-added",
  "sign-in-method-removed",
  // Retired: nothing sends these now. They stay renderable, as aliases of the two above, until
  // every email queued under them has gone out. Remove them in the next release.
  "social-account-linked",
  "social-account-unlinked",
  "unconfirmed-password-removed",
  "new-device-login",
  "password-changed-elsewhere",
  "password-changed-sessions-not-revoked",
  "change-email",
  "account-deletion-requested",
  "account-deletion-cancelled",
  "data-export-requested",
  "data-export-ready",
  "account-deletion-reminder",
  "account-deletion-held",
  "account-deletion-completed",
  "staff-email-change-confirm",
  "staff-email-change-notice",
  "staff-email-change-cancelled-notice",
] as const;

type AuthTemplateName = (typeof names)[number];

/** What every lax account security notice states: when, on which device, and where to secure the account. */
type SecurityNoticeVars = {
  userName?: string | null;
  /** Europe/London time, formatted by the sender. */
  whenDisplay: string;
  /** Browser and system label; absent when the request carried no user agent. */
  deviceLabel?: string | null;
  secureAccountUrl: string;
};

type LegacySocialNoticeVars = {
  provider: "google" | "apple";
  userName?: string | null;
};

/** Which way to sign in changed. */
type SignInMethodNoticeVars = {
  /** Already in display form: "Google", "Apple" or "A passkey". */
  methodLabel: string;
  /** The passkey's name or the address the provider reported; left out when there is none. */
  detail?: string | null;
};

type AuthTemplateVarsBase = {
  "account-suspended": {
    userName?: string | null;
    supportContactEmail: string;
  };
  welcome: {
    userName?: string | null;
  };
  "verify-email": {
    verificationUrl: string;
    userName?: string | null;
  };
  /** To the address of an account that already exists, when someone signs up with it again. */
  "account-exists": {
    /** The issuer's sign-in page. */
    signInUrl: string;
    /** The issuer's page that asks for a password reset. */
    resetPasswordUrl: string;
    userName?: string | null;
  };
  /** To an account whose address was never confirmed: a link to choose its password. */
  "account-setup": {
    setupUrl: string;
    userName?: string | null;
    expirationMinutes: number;
  };
  "account-activation": {
    activationUrl: string;
    userName?: string | null;
    expirationMinutes: number;
  };
  "sign-in-link": {
    signInUrl: string;
    userName?: string | null;
    expirationMinutes: number;
  };
  "reset-password": {
    resetLink: string;
    userEmail: string;
    userName?: string | null;
    expirationMinutes: number;
  };
  /** Sent when a forgot-password is requested for an account that exists
   * but has no credential row (i.e. was created via Google/Apple). The
   * privacy contract requires the public response to be identical to other
   * branches; tailored guidance is delivered only to the inbox owner.
   */
  "oauth-account-reset-attempt": {
    provider: "google" | "apple";
    signInUrl: string;
    settingsUrl: string;
    userEmail: string;
    userName?: string | null;
  };
  "password-changed": SecurityNoticeVars;
  "2fa-enabled": SecurityNoticeVars;
  "2fa-disabled": SecurityNoticeVars;
  "2fa-reset-by-support": SecurityNoticeVars;
  "backup-codes-regenerated": SecurityNoticeVars;
  "email-changed": SecurityNoticeVars & {
    previousEmail: string;
    newEmail: string;
    /** Which inbox received this message: the copy differs for the old and the new address. */
    recipient: "previous" | "new";
  };
  "phone-verified": SecurityNoticeVars & {
    /** Already masked, for example "+44 •••• 1234". */
    maskedPhone: string;
  };
  "phone-removed": SecurityNoticeVars & {
    /** Already masked, for example "+44 •••• 1234". */
    maskedPhone: string;
  };
  "sign-in-method-added": SecurityNoticeVars & SignInMethodNoticeVars;
  /**
   * Also accepts the old `providerName` ("Google") when `methodLabel` is missing, so an email
   * queued before the change still renders.
   */
  "sign-in-method-removed": SecurityNoticeVars &
    (
      | SignInMethodNoticeVars
      | { methodLabel?: undefined; detail?: undefined; providerName: string }
    );
  /** The retired emails as they were queued: a provider and a name, with no time or link. */
  "social-account-linked": LegacySocialNoticeVars;
  "social-account-unlinked": LegacySocialNoticeVars;
  "unconfirmed-password-removed": SecurityNoticeVars & {
    /** The provider that proved the email, already in display form: "Google" or "Apple". */
    providerName: string;
  };
  "new-device-login": SecurityNoticeVars & {
    /** lax account's signed-in devices list; absent on an email queued before it existed. */
    reviewDevicesUrl?: string | null;
  };
  "password-changed-elsewhere": {
    userName?: string | null;
  };
  "password-changed-sessions-not-revoked": {
    userName?: string | null;
    sessionsSettingsUrl: string;
  };
  /** The grace period has started: says when the data is erased and how to stop it. */
  "account-deletion-requested": SecurityNoticeVars & {
    /** Day the grace period ends, formatted by the sender (Europe/London). */
    effectiveDateDisplay: string;
    /** Days between the request and erasure. */
    graceDays: number;
    /** lax account's "Delete your account" page, where the request can be cancelled. */
    cancelDeletionUrl: string;
  };
  "account-deletion-cancelled": SecurityNoticeVars;
  /** A copy of the person's data was requested: says when and on which device, like any security notice. */
  "data-export-requested": SecurityNoticeVars;
  /** The copy is ready. Links to lax account, never to the file. */
  "data-export-ready": {
    userName?: string | null;
    /** lax account's download page, where a recent sign-in releases the file. */
    dataExportUrl: string;
    /** When the copy is deleted, formatted by the sender (Europe/London). */
    expiresDisplay: string;
    /** Days the copy stays available. */
    retentionDays: number;
  };
  /** Sent a week before the personal data is erased. */
  "account-deletion-reminder": {
    userName?: string | null;
    /** Day the data is erased, formatted by the sender (Europe/London). */
    effectiveDateDisplay: string;
    /** Whole days left, as the sender counted them. */
    daysLeft: number;
    cancelDeletionUrl: string;
  };
  /** The purge found something open and kept the details; says what, and when it looks again. */
  "account-deletion-held": {
    userName?: string | null;
    /** The wording below comes from one copy file so it can be reviewed as a whole. */
    title: string;
    basis: string;
    reasonsIntro: string;
    reasons: string[];
    /** "We'll check again on 4 December." */
    recheck: string;
    resolution: string;
    cancelDeletionUrl: string;
  };
  /**
   * Sent to an address copied just before the account was erased. It carries no name or other
   * personal detail, because the row that holds it outlives the account.
   */
  "account-deletion-completed": {
    /** Day the data was erased, formatted by the sender (Europe/London). */
    erasedOnDisplay: string;
  };
  "change-email": {
    confirmationUrl: string;
    oldEmail: string;
    newEmail: string;
    userName?: string | null;
    /** Which inbox received this message — copy differs for current vs new address. */
    recipient: "current" | "new";
    /** How long the confirmation link works; absent on a message queued before it was sent. */
    validForDays?: number;
  };
  /** To the new address once LAX client services have started the change; the person opens the link. */
  "staff-email-change-confirm": {
    confirmationUrl: string;
    oldEmail: string;
    newEmail: string;
    userName?: string | null;
    /** How long the link works. */
    validForDays: number;
  };
  /** To the address on file when LAX client services start moving the account to a new one. */
  "staff-email-change-notice": SecurityNoticeVars & {
    newEmail: string;
  };
  /** To the address on file when LAX staff cancel a pending change of it. */
  "staff-email-change-cancelled-notice": SecurityNoticeVars;
};

/** Shared account mail may say which product the person is acting in; the footer then names its company. */
type AuthTemplateVars = { [K in AuthTemplateName]: AuthTemplateVarsBase[K] & EmailProductVars };

export const authTemplates = {
  names,
  vars: {} as AuthTemplateVars,
  recipientResolution: {
    "account-suspended": "live",
    welcome: "live",
    "verify-email": "live",
    "account-exists": "live",
    "account-setup": "live",
    "account-activation": "live",
    "sign-in-link": "live",
    "reset-password": "live",
    "oauth-account-reset-attempt": "live",
    "password-changed": "live",
    "2fa-enabled": "live",
    "2fa-disabled": "live",
    "2fa-reset-by-support": "live",
    "backup-codes-regenerated": "live",
    "email-changed": "snapshot",
    "phone-verified": "live",
    "phone-removed": "live",
    "sign-in-method-added": "live",
    "sign-in-method-removed": "live",
    "social-account-linked": "live",
    "social-account-unlinked": "live",
    "unconfirmed-password-removed": "live",
    "new-device-login": "live",
    "password-changed-elsewhere": "live",
    "password-changed-sessions-not-revoked": "live",
    "change-email": "snapshot",
    "account-deletion-requested": "live",
    "account-deletion-cancelled": "live",
    "data-export-requested": "live",
    "data-export-ready": "live",
    "account-deletion-reminder": "live",
    "account-deletion-held": "live",
    "account-deletion-completed": "snapshot",
    // Each goes to an address the account does not (or no longer) holds, so it is fixed at send.
    "staff-email-change-confirm": "snapshot",
    "staff-email-change-notice": "snapshot",
    // The account keeps its address, so the notice goes to whatever it is now.
    "staff-email-change-cancelled-notice": "live",
  },
} satisfies TemplateDomainSlice<AuthTemplateName, AuthTemplateVars>;

export type { AuthTemplateName, AuthTemplateVars };
