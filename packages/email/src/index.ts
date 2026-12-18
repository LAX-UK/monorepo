export { OutboxAlertMailer, type AlertMailerOptions } from "./alert-mailer.js";
export { EMAIL_DEFAULT_CURRENCY, formatMoneyMajor } from "./format-money.js";
export {
  MAX_MESSAGE_ID_LENGTH,
  MAX_REFERENCE_IDS,
  checkedInReplyTo,
  checkedReferences,
  isValidMessageId,
} from "./message-ids.js";
export { failedRowRetryable, type FailedRowFacts } from "./failed-row-retry.js";
export { emailProductFor } from "./email-product.js";
export { enquiryGreeting, firstNameOf } from "./enquiry-greeting.js";
export { enquiryReplySubject } from "./enquiry-reply-subject.js";
export { PermanentSendError, isPermanentSendError } from "./permanent-send-error.js";
export {
  BUYER_DEFAULT_NO_CHARGES,
  buyerDefaultCopy,
  paymentReminderCopy,
  type BuyerDefaultAudience,
  type BuyerDefaultCopy,
  type BuyerDefaultOutcomeKey,
  type PaymentReminderCopy,
  type PaymentReminderHoldKey,
  type PaymentReminderStepKey,
} from "./buyer-default-copy.js";
export {
  REOFFER_INVOICE_DUE_DAYS,
  offerAcceptedCopy,
  offerClosedCopy,
  offerMadeCopy,
  offerReminderCopy,
  reofferBindingTerms,
  reofferPriceText,
  reofferStaffCopy,
  sellerConsentReminderCopy,
  sellerConsentRequestCopy,
  sellerOutcomeCopy,
  type ReofferClosedOutcome,
  type ReofferMoney,
  type ReofferNoticeCopy,
  type ReofferSellerKind,
  type ReofferSellerOutcome,
  type ReofferStaffOutcome,
} from "./reoffer-copy.js";
export { renderEmail } from "./render.js";
export {
  emailAttachments,
  storedEmailAttachments,
  type EmailAttachment,
  type StoredEmailAttachment,
} from "./attachments.js";
export {
  MARKETING_OPT_OUT_EMAIL_TEMPLATES,
  OPTIONAL_EMAIL_TEMPLATES,
  isOptionalEmailTemplate,
  suppressionBlocksTemplate,
} from "./suppression-policy.js";
export {
  EMAIL_TEMPLATE_LABELS,
  describeEmailTemplate,
  type EmailTemplateDescription,
} from "./template-labels.js";
export { SNAPSHOT_DISCARDED_AFTER_SEND } from "./snapshot-retention.js";
export {
  ConsoleEmailService,
  PostmarkEmailService,
  bindEmailQueue,
  emailHash,
} from "./outbox-service.js";
export type { EmailQueue, EmailQueuePayload } from "./outbox-service.js";
export type {
  EmailCategory,
  EmailEnqueueInput,
  EmailSenderPayload,
  EmailStream,
  IEmailSender,
  IEmailService,
  FailedEmailRetryOutcome,
  IFailedEmailRetry,
  ITransactionalEmailOutbox,
} from "./service.js";
export {
  RECIPIENT_RESOLUTION,
  templateNames,
  type RecipientResolution,
  type RenderedEmail,
  type TemplateName,
  type TemplateVarsByName,
} from "./types.js";
export { RecipientClock } from "./recipient-clock.js";
export type { EmailMoment, ZoneNote } from "./templates/types/moment.js";
