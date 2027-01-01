import { webPublicCacheInvalidatorFromEnv } from "@auction/background-runtime";
import { PublicPageCacheNotificationSender } from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import { parsePaymentTierLimits } from "@auction/domain";
import {
  laxAccountPageUrl,
  resolveLaxAccountOrigin,
} from "@auction/lax-ecosystem/lax-account-origin";
import { emailTemplateIsSent } from "@auction/persistence/lib";
import {
  DrizzleBidMembershipReader,
  DrizzleBidRepository,
  DrizzleClosingSoonEmailLotRepository,
  DrizzleInvoiceDetailsRepository,
  DrizzlePartnerClosingTodayReader,
  DrizzleRecipientZoneReader,
  DrizzleSaleRepository,
  DrizzleWatchlistReminderRepository,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { EmailNotificationChannel } from "../infrastructure/email-notification.channel.js";
import { InAppNotificationChannel } from "../infrastructure/in-app-notification.channel.js";
import { NoOpPushSender } from "../infrastructure/no-op-push.sender.js";
import { PaymentInvoiceDetailsReader } from "../infrastructure/payment-invoice-details.reader.js";
import { PushNotificationChannel } from "../infrastructure/push-notification.channel.js";
import { RedisIdempotencyStore } from "../infrastructure/redis-idempotency.store.js";
import { RedisNotificationSender } from "../infrastructure/redis-notification.sender.js";
import { RedisUserNotificationPublisher } from "../infrastructure/redis-user-notification.publisher.js";
import { WebPushSender } from "../infrastructure/web-push.sender.js";
import { WhatsappNotificationChannel } from "../infrastructure/whatsapp-notification.channel.js";
import { createAppLogger, createBaseLogger } from "../lib/logger.js";
import {
  notificationSettingsUrl,
  notificationUnsubscribeUrl,
} from "../lib/notification-email-links.js";
import { recordMoneyPathEvent } from "../middleware/metrics.js";
import { ClosingSoonEmailPlanner } from "../services/closing-soon/closing-soon-email.planner.js";
import type { IPushSender } from "../services/interfaces/push.js";
import type { InvoiceAddressingService } from "../services/invoice-addressing.js";
import { MediaUrlResolver } from "../services/media-url-resolver.js";
import { NotificationDeliveryPolicy } from "../services/notification-delivery.policy.js";
import { NotificationOutboxProcessor } from "../services/notification-outbox.processor.js";
import { NotificationOutboxService } from "../services/notification-outbox.service.js";
import { NotificationDispatcher } from "../services/notification.dispatcher.js";
import { NotificationService } from "../services/notification.service.js";
import { PartnerClosingTodayEmailJob } from "../services/partner-closing-today/partner-closing-today-email.job.js";
import { QuietHoursChecker } from "../services/quiet-hours.checker.js";
import { StableSigningPolicy } from "../services/signed-url-policy.js";
import type { ContainerInfra } from "./create-infra.js";
import type { ContainerPlatformCore } from "./create-platform-core.js";
import type { ContainerRepositories } from "./create-repositories.js";

export type ContainerPlatformNotificationServices = {
  userNotificationPublisher: RedisUserNotificationPublisher;
  notificationService: NotificationService;
  notificationDispatcher: NotificationDispatcher;
  notificationOutboxService: NotificationOutboxService;
  notificationOutboxProcessor: NotificationOutboxProcessor;
  partnerClosingTodayEmails: PartnerClosingTodayEmailJob;
};

export type CreatePlatformNotificationServicesInput = {
  env: Env;
  db: Database;
  infra: ContainerInfra;
  repos: ContainerRepositories;
  core: ContainerPlatformCore;
  /** The shared bill-to resolver; the payment-due email reads the same name and address. */
  invoiceAddressingService: InvoiceAddressingService;
};

export function createPlatformNotificationServices(
  input: CreatePlatformNotificationServicesInput,
): ContainerPlatformNotificationServices {
  const { env, infra, repos } = input;
  const { redis, emailService } = infra;
  const {
    notificationWriteRepo,
    pushSubscriptionRepository,
    userRepo,
    notificationPreferenceRepository,
    notificationOutboxRepository,
    notificationAccountMuteRepository,
  } = repos;

  const publicPageLog = createAppLogger(env);
  const notifier = new PublicPageCacheNotificationSender(
    new RedisNotificationSender(redis),
    webPublicCacheInvalidatorFromEnv(env),
    (err, lotId) => publicPageLog.warn({ err, lotId }, "web_public_cache_invalidate_failed"),
  );
  const userNotificationPublisher = new RedisUserNotificationPublisher(redis);
  const notificationService = new NotificationService(notifier, notifier);

  const quietHoursChecker = new QuietHoursChecker();
  const pushSender: IPushSender =
    env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT
      ? new WebPushSender(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY, env.VAPID_SUBJECT)
      : new NoOpPushSender();

  const inAppChannel = new InAppNotificationChannel(
    notificationWriteRepo,
    userNotificationPublisher,
    infra.cache,
  );
  const pushChannel = new PushNotificationChannel(pushSender, pushSubscriptionRepository);
  const deliveryPolicy = new NotificationDeliveryPolicy(
    notificationPreferenceRepository,
    notificationAccountMuteRepository,
  );
  const recipientZones = new DrizzleRecipientZoneReader(input.db);
  const changeZoneUrl = laxAccountPageUrl(
    resolveLaxAccountOrigin(env.LAX_ACCOUNT_PUBLIC_ORIGIN, env.NODE_ENV),
    "timeZone",
  );
  // The picture sits in an inbox for days, so its link outlasts the usual short signature.
  const emailImages = new MediaUrlResolver(
    infra.objectStorage,
    env.STORAGE_READ_MODE,
    new StableSigningPolicy(Math.max(env.SIGNED_GET_TTL_SEC, 86_400)),
  );
  const closingSoonLedger = new DrizzleClosingSoonEmailLotRepository(input.db);
  const emailChannel = new EmailNotificationChannel(
    emailService,
    userRepo,
    env.WEB_ORIGIN,
    env.EMAIL_UNSUBSCRIBE_SECRET,
    new DrizzleInvoiceDetailsRepository(input.db),
    recipientZones,
    changeZoneUrl,
    new PaymentInvoiceDetailsReader({
      invoices: repos.bidInvoiceRepository,
      lots: repos.lotRepo,
      accounts: repos.legalEntityRepository,
      memberships: new DrizzleBidMembershipReader(input.db),
      limits: parsePaymentTierLimits(env),
      addressing: input.invoiceAddressingService,
      metrics: { record: recordMoneyPathEvent },
      log: createBaseLogger(env).child({ component: "payment_invoice_email" }),
    }),
    laxAccountPageUrl(
      resolveLaxAccountOrigin(env.LAX_ACCOUNT_PUBLIC_ORIGIN, env.NODE_ENV),
      "addresses",
    ),
    () => new Date(),
    // Built and wired, but the closing-soon template is still listed as not sent yet, so the
    // channel never reaches the planner until that gate is removed.
    new ClosingSoonEmailPlanner({
      lots: repos.lotRepo,
      sales: new DrizzleSaleRepository(input.db),
      bids: new DrizzleBidRepository(input.db),
      reminders: new DrizzleWatchlistReminderRepository(input.db),
      images: emailImages,
      sent: closingSoonLedger,
      // The dispatcher's own mute reader: one rule for who is silenced.
      mutes: notificationAccountMuteRepository,
      // The dispatcher's own delivery rule, so a reminder's email is judged the way it is delivered.
      delivery: deliveryPolicy,
      claims: new RedisIdempotencyStore(redis),
    }),
  );
  const channels = env.ENABLE_WHATSAPP_CHANNEL
    ? [inAppChannel, pushChannel, emailChannel, new WhatsappNotificationChannel()]
    : [inAppChannel, pushChannel, emailChannel];
  const notificationDispatcher = new NotificationDispatcher(
    channels,
    notificationPreferenceRepository,
    quietHoursChecker,
    notificationAccountMuteRepository,
    deliveryPolicy,
  );
  const notificationOutboxService = new NotificationOutboxService(notificationOutboxRepository);
  const notificationOutboxProcessor = new NotificationOutboxProcessor(
    notificationOutboxRepository,
    notificationDispatcher,
  );

  const partnerClosingTodayEmails = new PartnerClosingTodayEmailJob({
    enabled: () => emailTemplateIsSent("partner-closing-today"),
    watches: new DrizzlePartnerClosingTodayReader(input.db),
    told: closingSoonLedger,
    sales: new DrizzleSaleRepository(input.db),
    lots: repos.lotRepo,
    users: userRepo,
    zones: recipientZones,
    reminders: new DrizzleWatchlistReminderRepository(input.db),
    delivery: deliveryPolicy,
    emailChannel,
    email: emailService,
    images: emailImages,
    links: {
      webBaseUrl: env.WEB_ORIGIN,
      partnerSiteUrl: env.ATG_WHITE_LABEL_BASE_URL ?? null,
      changeZoneUrl,
      manageUrl: notificationSettingsUrl(env.WEB_ORIGIN),
      unsubscribeUrl: (userId, type) =>
        notificationUnsubscribeUrl({
          webBaseUrl: env.WEB_ORIGIN,
          secret: env.EMAIL_UNSUBSCRIBE_SECRET,
          userId,
          type,
        }),
    },
    signInWithAccount: env.ATG_SSO_LINKS_ENABLED,
  });

  return {
    partnerClosingTodayEmails,
    userNotificationPublisher,
    notificationService,
    notificationDispatcher,
    notificationOutboxService,
    notificationOutboxProcessor,
  };
}
