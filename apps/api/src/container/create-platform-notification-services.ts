import { webPublicCacheInvalidatorFromEnv } from "@auction/background-runtime";
import { PublicPageCacheNotificationSender } from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import { parsePaymentTierLimits } from "@auction/domain";
import {
  laxAccountPageUrl,
  resolveLaxAccountOrigin,
} from "@auction/lax-ecosystem/lax-account-origin";
import {
  DrizzleBidMembershipReader,
  DrizzleInvoiceDetailsRepository,
  DrizzleRecipientZoneReader,
} from "@auction/persistence/repositories";
import type { Env } from "../env.js";
import { EmailNotificationChannel } from "../infrastructure/email-notification.channel.js";
import { InAppNotificationChannel } from "../infrastructure/in-app-notification.channel.js";
import { NoOpPushSender } from "../infrastructure/no-op-push.sender.js";
import { PaymentInvoiceDetailsReader } from "../infrastructure/payment-invoice-details.reader.js";
import { PushNotificationChannel } from "../infrastructure/push-notification.channel.js";
import { RedisNotificationSender } from "../infrastructure/redis-notification.sender.js";
import { RedisUserNotificationPublisher } from "../infrastructure/redis-user-notification.publisher.js";
import { WebPushSender } from "../infrastructure/web-push.sender.js";
import { WhatsappNotificationChannel } from "../infrastructure/whatsapp-notification.channel.js";
import { createAppLogger, createBaseLogger } from "../lib/logger.js";
import { recordMoneyPathEvent } from "../middleware/metrics.js";
import type { IPushSender } from "../services/interfaces/push.js";
import type { InvoiceAddressingService } from "../services/invoice-addressing.js";
import { NotificationOutboxProcessor } from "../services/notification-outbox.processor.js";
import { NotificationOutboxService } from "../services/notification-outbox.service.js";
import { NotificationDispatcher } from "../services/notification.dispatcher.js";
import { NotificationService } from "../services/notification.service.js";
import { QuietHoursChecker } from "../services/quiet-hours.checker.js";
import type { ContainerInfra } from "./create-infra.js";
import type { ContainerPlatformCore } from "./create-platform-core.js";
import type { ContainerRepositories } from "./create-repositories.js";

export type ContainerPlatformNotificationServices = {
  userNotificationPublisher: RedisUserNotificationPublisher;
  notificationService: NotificationService;
  notificationDispatcher: NotificationDispatcher;
  notificationOutboxService: NotificationOutboxService;
  notificationOutboxProcessor: NotificationOutboxProcessor;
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
  const emailChannel = new EmailNotificationChannel(
    emailService,
    userRepo,
    env.WEB_ORIGIN,
    env.EMAIL_UNSUBSCRIBE_SECRET,
    new DrizzleInvoiceDetailsRepository(input.db),
    new DrizzleRecipientZoneReader(input.db),
    laxAccountPageUrl(
      resolveLaxAccountOrigin(env.LAX_ACCOUNT_PUBLIC_ORIGIN, env.NODE_ENV),
      "timeZone",
    ),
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
  );
  const channels = env.ENABLE_WHATSAPP_CHANNEL
    ? [inAppChannel, pushChannel, emailChannel, new WhatsappNotificationChannel()]
    : [inAppChannel, pushChannel, emailChannel];
  const notificationDispatcher = new NotificationDispatcher(
    channels,
    notificationPreferenceRepository,
    quietHoursChecker,
    notificationAccountMuteRepository,
  );
  const notificationOutboxService = new NotificationOutboxService(notificationOutboxRepository);
  const notificationOutboxProcessor = new NotificationOutboxProcessor(
    notificationOutboxRepository,
    notificationDispatcher,
  );

  return {
    userNotificationPublisher,
    notificationService,
    notificationDispatcher,
    notificationOutboxService,
    notificationOutboxProcessor,
  };
}
