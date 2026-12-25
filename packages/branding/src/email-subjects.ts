import { LAX_PRODUCT_NAMES } from "./product-names.js";
import { SITE_NAME } from "./site.js";

const ACCOUNT = LAX_PRODUCT_NAMES.account;

/** Centralised transactional email subjects (templates should import from here). */
export const emailSubjects = {
  passwordChanged: `Your ${ACCOUNT} password was changed`,
  twoFactorEnabled: `Two-step verification was turned on for your ${ACCOUNT}`,
  twoFactorDisabled: `Two-step verification was turned off for your ${ACCOUNT}`,
  twoFactorResetBySupport: "Two-step verification was reset by lax support",
  backupCodesRegenerated: `New backup codes were created for your ${ACCOUNT}`,
  accountDeletionRequested: `Your ${ACCOUNT} is scheduled for deletion`,
  accountDeletionReminder: `Your ${ACCOUNT} will be deleted next week`,
  accountDeletionHeld: `Your ${ACCOUNT} deletion is on hold`,
  accountDeletionCompleted: `Your ${ACCOUNT} was deleted`,
  accountDeletionCancelled: `Deletion of your ${ACCOUNT} was cancelled`,
  dataExportRequested: "A copy of your data was requested",
  dataExportReady: "Your data is ready",
  emailChanged: `The email address on your ${ACCOUNT} was changed`,
  staffEmailChangeStarted: "Your account email is being changed by lax client services",
  staffEmailChangeConfirm: "Confirm your new email address",
  staffEmailChangeCancelled: "Your email address change was cancelled",
  phoneVerified: `A phone number was verified on your ${ACCOUNT}`,
  signInMethodAdded: `A way to sign in was added to your ${ACCOUNT}`,
  signInMethodRemoved: `A way to sign in was removed from your ${ACCOUNT}`,
  unconfirmedPasswordRemoved: `We secured your ${ACCOUNT}`,
  phoneRemoved: `The phone number on your ${ACCOUNT} was removed`,
  newDeviceLogin: `New sign-in to your ${ACCOUNT}`,
  passwordChangedElsewhere: `Your ${SITE_NAME} password was reset from another session`,
  passwordChangedSessionsNotRevoked: `Action needed: review active ${SITE_NAME} sessions`,
  kycResubmissionRequired: `Action needed on your ${SITE_NAME} identity verification`,
  kycApproved: `Your ${SITE_NAME} identity is verified`,
  kycDeclined: `We couldn't verify your ${SITE_NAME} identity`,
  submissionApproved: `Your ${SITE_NAME} submission was accepted`,
  submissionConverted: `Draft lot created for your ${SITE_NAME} submission`,
  submissionRejected: `Update on your ${SITE_NAME} submission`,
  submissionDraftReminder: `Reminder: finish your ${SITE_NAME} submission`,
  submissionChangesRequested: `Your ${SITE_NAME} submission needs changes`,
  consignmentAgreementReminder: `Reminder: accept your ${SITE_NAME} consignment agreement`,
  consignmentUpdate: `An update on your ${SITE_NAME} consignment`,
} as const;
