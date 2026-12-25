import crypto from "node:crypto";
import { SITE_CONTACT_EMAIL } from "@auction/branding";
import type { Database } from "@auction/db";
import type { IEmailService, IFailedEmailRetry, ITransactionalEmailOutbox } from "@auction/email";
import type {
  IAdminDomainEventReader,
  IEnquirableLotReader,
  ILegalEntityMembershipReader,
  ITransactionRunner,
} from "@auction/persistence/interfaces";
import {
  DrizzleAlertSubscriberErasureRepository,
  DrizzleEnquirableLotReader,
  DrizzleEnquiryAttachmentRepository,
  DrizzleEnquiryErasureRepository,
  DrizzleEnquiryInboundRepository,
  DrizzleEnquiryInboundThreadReader,
  DrizzleEnquiryNoteRepository,
  DrizzleEnquiryQuarantineReviewRepository,
  DrizzleEnquiryReplyDeliveryReader,
  DrizzleEnquiryReplyDraftRepository,
  DrizzleEnquiryReplyRepository,
  DrizzleEnquiryRoutingRepository,
  DrizzleMarketingEnquiryRepository,
  DrizzleUserRepository,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { createBaseLogger } from "../lib/logger.js";
import type { IDomainEventSink } from "../services/domain-event-sink.js";
import type { IEnquiryQuarantineDesk } from "../services/interfaces/enquiry-quarantine.js";
import type {
  IEnquiryReplies,
  IEnquiryReplyDrafts,
  IEnquiryRouting,
  IMarketingEnquiryDesk,
  IMarketingEnquiryIntake,
} from "../services/interfaces/marketing-enquiry-service.js";
import type { IObjectStorage } from "../services/interfaces/object-storage.js";
import type { IRateLimitStore } from "../services/interfaces/rate-limit-store.js";
import { EmailEnquiryAcknowledgement } from "../services/marketing-enquiry/email-enquiry-acknowledgement.js";
import { EmailMarketingEnquiryAlert } from "../services/marketing-enquiry/email-marketing-enquiry-alert.js";
import { EnquirerAccountResolver } from "../services/marketing-enquiry/enquirer-account.resolver.js";
import { EnquirerOrganisationsService } from "../services/marketing-enquiry/enquirer-organisations.service.js";
import { UserRepositoryAssigneeDirectory } from "../services/marketing-enquiry/enquiry-assignee-directory.js";
import { EnquiryDeskService } from "../services/marketing-enquiry/enquiry-desk.service.js";
import {
  HmacEnquiryDraftTokens,
  type IEnquiryDraftTokens,
} from "../services/marketing-enquiry/enquiry-draft-token.js";
import {
  EnquiryErasureService,
  type IEnquiryErasure,
} from "../services/marketing-enquiry/enquiry-erasure.service.js";
import {
  EnquiryInboundReplyService,
  noEnquiryReplyAlert,
} from "../services/marketing-enquiry/enquiry-inbound-reply.service.js";
import { EnquiryQuarantineService } from "../services/marketing-enquiry/enquiry-quarantine.service.js";
import { EnquiryReplyAddresses } from "../services/marketing-enquiry/enquiry-reply-address.js";
import { EnquiryReplyDraftService } from "../services/marketing-enquiry/enquiry-reply-draft.service.js";
import { EnquiryReplyStatusService } from "../services/marketing-enquiry/enquiry-reply-status.service.js";
import { EnquiryReplyService } from "../services/marketing-enquiry/enquiry-reply.service.js";
import { EnquiryRoutingService } from "../services/marketing-enquiry/enquiry-routing.service.js";
import {
  EnquirySubmissionService,
  type IEnquirySubmission,
} from "../services/marketing-enquiry/enquiry-submission.service.js";
import { noMarketingEnquiryAlert } from "../services/marketing-enquiry/marketing-enquiry-alert.js";
import { MarketingEnquiryService } from "../services/marketing-enquiry/marketing-enquiry.service.js";

export type CreateMarketingEnquiryServicesInput = {
  db: Database;
  env: Pick<
    Env,
    | "BID_ENQUIRY_NOTIFICATION_EMAIL"
    | "WEB_ORIGIN"
    | "LOG_LEVEL"
    | "NODE_ENV"
    | "CHECK_IN_TOKEN_SECRET"
    | "PRIVATE_SALE_RECORD_RETENTION_YEARS"
    | "ENQUIRY_INBOUND_REPLIES_ENABLED"
    | "ENQUIRY_STAFF_REPLIES_ENABLED"
    | "ENQUIRY_REPLY_TO_ADDRESS"
    | "ENQUIRY_REPLY_TOKEN_SECRET"
    | "ENQUIRY_INBOUND_AUTHSERV_ID"
    | "ENQUIRY_INBOUND_SPF_RECEIVER"
  >;
  email: IEmailService;
  /** Queues an email inside the caller's transaction, and puts a failed one back, for staff replies. */
  emailOutbox: ITransactionalEmailOutbox & IFailedEmailRetry;
  /** Counters for the staff reply limits. */
  rateLimitStore: IRateLimitStore;
  memberships: Pick<
    ILegalEntityMembershipReader,
    "findActiveMembership" | "listActiveMembershipsForUser"
  >;
  transactionRunner: ITransactionRunner;
  events: IDomainEventSink;
  drafts: IEnquiryDraftTokens;
  /** The audit trail's reader, for one enquiry's history. */
  history: Pick<IAdminDomainEventReader, "listRedacted" | "actorNames">;
  /** Private object storage, for signed attachment links. */
  storage: Pick<IObjectStorage, "createPresignedGet">;
};

/**
 * Draft tokens for visitors who upload files before they send an enquiry. The key is derived
 * from the check-in secret, so the two kinds of token can never stand in for each other.
 */
export function createEnquiryDraftTokens(
  env: Pick<Env, "CHECK_IN_TOKEN_SECRET">,
): IEnquiryDraftTokens {
  return new HmacEnquiryDraftTokens({
    secret: crypto
      .createHmac("sha256", env.CHECK_IN_TOKEN_SECRET)
      .update("enquiry-draft-token:v1")
      .digest("hex"),
    now: () => new Date(),
  });
}

export type MarketingEnquiryServices = {
  intake: IMarketingEnquiryIntake;
  desk: IMarketingEnquiryDesk;
  routing: IEnquiryRouting;
  /** Staff answers to the sender; null while `ENQUIRY_STAFF_REPLIES_ENABLED` is off. */
  replies: IEnquiryReplies | null;
  /** Reply drafts and who else is writing; null while `ENQUIRY_STAFF_REPLIES_ENABLED` is off. */
  replyDrafts: IEnquiryReplyDrafts | null;
  /** Staff-initiated erasure of a sender's enquiries. */
  erasure: IEnquiryErasure;
  /** Draft tokens for visitors who upload files before they send an enquiry. */
  drafts: IEnquiryDraftTokens;
  /** Takes a request to the enquiry it makes: whose account, and whose files, go with it. */
  submission: IEnquirySubmission;
  /** The lots a visitor may enquire about. */
  lots: IEnquirableLotReader;
  /** The organisations the signed-in person may enquire for. */
  organisations: EnquirerOrganisationsService;
  /** Sender replies from the Postmark inbound webhook; null while replies by email are off. */
  inboundReplies: EnquiryInboundReplyService | null;
  /**
   * Staff review of held inbound mail. Present with the flag off too, so mail held while it was
   * on can still be reviewed after it is turned off.
   */
  quarantine: IEnquiryQuarantineDesk;
};

/**
 * Enquiries: stored in the Bid database, routed to a specialist, worked from the staff Enquiries
 * list and, when `BID_ENQUIRY_NOTIFICATION_EMAIL` is set, sent to that inbox through the email outbox.
 */
export function createMarketingEnquiryServices(
  input: CreateMarketingEnquiryServicesInput,
): MarketingEnquiryServices {
  const inbox = input.env.BID_ENQUIRY_NOTIFICATION_EMAIL;
  const log = createBaseLogger(input.env);
  const enquiries = new DrizzleMarketingEnquiryRepository(input.db);
  const routing = new DrizzleEnquiryRoutingRepository(input.db);
  const replyAddresses =
    input.env.ENQUIRY_INBOUND_REPLIES_ENABLED &&
    input.env.ENQUIRY_REPLY_TO_ADDRESS &&
    input.env.ENQUIRY_REPLY_TOKEN_SECRET
      ? new EnquiryReplyAddresses({
          baseAddress: input.env.ENQUIRY_REPLY_TO_ADDRESS,
          secret: input.env.ENQUIRY_REPLY_TOKEN_SECRET,
        })
      : null;
  const alert = inbox
    ? new EmailMarketingEnquiryAlert({
        email: input.email,
        inbox,
        webOrigin: input.env.WEB_ORIGIN,
      })
    : null;
  const users = new DrizzleUserRepository(input.db);
  const assignees = new UserRepositoryAssigneeDirectory(users);
  const inboundRepository = new DrizzleEnquiryInboundRepository(input.db);
  const lots = new DrizzleEnquirableLotReader(input.db);
  const intake = new MarketingEnquiryService({
    enquiries,
    routing,
    attachments: new DrizzleEnquiryAttachmentRepository(),
    lots,
    transactionRunner: input.transactionRunner,
    events: input.events,
    acknowledgement: new EmailEnquiryAcknowledgement({
      email: input.email,
      webOrigin: input.env.WEB_ORIGIN,
      contactEmail: SITE_CONTACT_EMAIL,
      replyAddressFor: replyAddresses ? (id) => replyAddresses.addressFor(id) : undefined,
    }),
    onAcknowledgementFailed: (enquiryId, error) =>
      log.error({ enquiryId, err: error }, "enquiry acknowledgement could not be queued"),
    alert: alert ?? noMarketingEnquiryAlert,
    onAlertFailed: (enquiryId, error) =>
      log.error({ enquiryId, err: error }, "marketing enquiry alert could not be queued"),
  });
  const { drafts } = input;
  return {
    intake,
    lots,
    submission: new EnquirySubmissionService({
      intake,
      drafts,
      identities: {
        identityOf: async (userId) => {
          const user = await users.findById(userId);
          return user ? { name: user.name, email: user.email } : null;
        },
      },
      accounts: new EnquirerAccountResolver({ memberships: input.memberships }),
    }),
    drafts,
    desk: new EnquiryDeskService({
      enquiries,
      notes: new DrizzleEnquiryNoteRepository(input.db),
      replies: new DrizzleEnquiryInboundThreadReader(input.db),
      // Same gate as sending: with the flag off, the thread shows no staff replies.
      replyStatus:
        input.env.ENQUIRY_STAFF_REPLIES_ENABLED && replyAddresses
          ? new EnquiryReplyStatusService({
              deliveries: new DrizzleEnquiryReplyDeliveryReader(input.db),
              addresses: replyAddresses,
              users,
            })
          : null,
      assignees,
      transactionRunner: input.transactionRunner,
      events: input.events,
      history: input.history,
      storage: input.storage,
      now: () => new Date(),
    }),
    erasure: new EnquiryErasureService({
      erasure: new DrizzleEnquiryErasureRepository({
        retentionYears: input.env.PRIVATE_SALE_RECORD_RETENTION_YEARS,
      }),
      alertSubscribers: new DrizzleAlertSubscriberErasureRepository(),
      transactionRunner: input.transactionRunner,
      events: input.events,
    }),
    organisations: new EnquirerOrganisationsService({ memberships: input.memberships }),
    inboundReplies: replyAddresses
      ? new EnquiryInboundReplyService({
          repository: inboundRepository,
          addresses: replyAddresses,
          transactionRunner: input.transactionRunner,
          events: input.events,
          alert: alert ?? noEnquiryReplyAlert,
          now: () => new Date(),
          authentication: {
            trustedAuthservId: input.env.ENQUIRY_INBOUND_AUTHSERV_ID,
            trustedSpfReceiver: input.env.ENQUIRY_INBOUND_SPF_RECEIVER,
          },
          onAlertFailed: (enquiryId, error) =>
            log.error({ enquiryId, err: error }, "enquiry reply alert could not be queued"),
        })
      : null,
    // Needs the thread address: without it a reply would go out with no way back to the thread.
    replies:
      input.env.ENQUIRY_STAFF_REPLIES_ENABLED && replyAddresses
        ? new EnquiryReplyService({
            enquiries,
            replies: new DrizzleEnquiryReplyRepository(input.db),
            users,
            outbox: input.emailOutbox,
            addresses: replyAddresses,
            rateLimits: input.rateLimitStore,
            transactionRunner: input.transactionRunner,
            events: input.events,
            webOrigin: input.env.WEB_ORIGIN,
            log,
          })
        : null,
    replyDrafts: input.env.ENQUIRY_STAFF_REPLIES_ENABLED
      ? new EnquiryReplyDraftService({
          enquiries,
          drafts: new DrizzleEnquiryReplyDraftRepository(input.db),
          users,
          now: () => new Date(),
          rateLimits: input.rateLimitStore,
        })
      : null,
    quarantine: new EnquiryQuarantineService({
      quarantine: new DrizzleEnquiryQuarantineReviewRepository(input.db),
      inbound: inboundRepository,
      enquiries,
      transactionRunner: input.transactionRunner,
      events: input.events,
      now: () => new Date(),
    }),
    routing: new EnquiryRoutingService({
      routing,
      assignees,
      transactionRunner: input.transactionRunner,
      events: input.events,
    }),
  };
}
