import type { IBidAuthority, ISalePaddleEnsurer } from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import { Sentry } from "@auction/observability";
import {
  DrizzleBidCeilingReader,
  DrizzlePaddleBidWindowReader,
  DrizzleSaleRegistrationCheckInReader,
  DrizzleTelephoneBidBookingDetailReader,
} from "@auction/persistence/repositories";
import { type Env, resolveStrictBidEligibilityEnabled } from "../env.js";
import { IdentityTelephoneBookingUserPhoneReader } from "../infrastructure/identity-telephone-booking-user-phone.reader.js";
import { RedisLotHistoryRefresh } from "../infrastructure/redis-lot-history-refresh.js";
import { createBaseLogger } from "../lib/logger.js";
import type { IIdentitySecurityClient } from "../services/interfaces/identity-issuer-client.js";
import type { TelephoneBidBookingServicePort } from "../services/interfaces/telephone-bid-booking-service.js";
import { PaddleService } from "../services/paddle.service.js";
import { SaleroomCheckInEligibilityValidator } from "../services/saleroom-check-in-eligibility.validator.js";
import { SaleroomCheckInService } from "../services/saleroom-check-in.service.js";
import { buildTelephoneBidBookingService } from "../services/telephone-bid-booking.service.js";
import { TelephoneBookingNotifier } from "../services/telephone-booking-notifier.js";
import { createBidAuthority, createBidIdentityEligibilityGate } from "./create-bid-eligibility.js";
import type { ContainerComplianceMedia } from "./create-compliance-media.js";
import type { ContainerInfra } from "./create-infra.js";
import type { ContainerPlatformServices } from "./create-platform-services.js";
import type { ContainerRepositories } from "./create-repositories.js";
import { createSalePaddleEnsurer } from "./create-sale-paddle-ensurer.js";

export type ContainerSaleRegistrationServices = {
  /** Who may bid for a legal entity; every bidding channel shares this one instance. */
  bidAuthority: IBidAuthority;
  telephoneBidBookingService: TelephoneBidBookingServicePort;
  /** Gives a bidder who needs no registration their sale paddle; never fails or delays its caller. */
  salePaddleEnsurer: ISalePaddleEnsurer & { drain(): Promise<void> };
  paddleService: PaddleService;
  saleroomCheckInService: SaleroomCheckInService;
};

export type CreateSaleRegistrationServicesInput = {
  env: Env;
  db: Database;
  identitySecurity: IIdentitySecurityClient;
  infra: ContainerInfra;
  repos: ContainerRepositories;
  platform: ContainerPlatformServices;
  complianceMedia: ContainerComplianceMedia;
};

export function createSaleRegistrationServices(
  input: CreateSaleRegistrationServicesInput,
): ContainerSaleRegistrationServices {
  const { env, db, identitySecurity, infra, repos, platform, complianceMedia } = input;
  const { cache } = infra;
  const {
    lotRepo,
    saleRepo,
    telephoneBidBookingRepo,
    paddleRepo,
    saleroomCheckInRepo,
    legalEntityRepository,
    amlHoldStore,
  } = repos;
  const { transactionalMailer, domainEventSink } = platform;
  const { kycService } = complianceMedia;

  const telephoneBookingNotifier = new TelephoneBookingNotifier(
    repos.userRepo,
    repos.saleRepo,
    transactionalMailer,
    repos.notificationWriteRepo,
    env.WEB_ORIGIN,
    env.OPS_SUPPORT_EMAIL,
  );
  const bidAuthority = createBidAuthority(db);
  const salePaddleEnsurer = createSalePaddleEnsurer({
    db,
    events: domainEventSink,
    channels: repos.atgLinkReader,
    refresh: new RedisLotHistoryRefresh(infra.redis),
    failures: {
      log: createBaseLogger(env),
      captureMessage: (message, context) => Sentry.captureMessage(message, context),
    },
  });
  const telephoneBidBookingService = buildTelephoneBidBookingService({
    repo: telephoneBidBookingRepo,
    detailReader: new DrizzleTelephoneBidBookingDetailReader(db),
    saleRepo,
    lotRepo,
    userPhoneReader: new IdentityTelephoneBookingUserPhoneReader(identitySecurity),
    legalEntityRepository,
    bidAuthority,
    identityEligibilityGate: createBidIdentityEligibilityGate(
      db,
      kycService,
      resolveStrictBidEligibilityEnabled(env),
    ),
    amlHoldStore,
    domainEventSink,
    notifier: telephoneBookingNotifier,
    paddles: salePaddleEnsurer,
    ceilings: new DrizzleBidCeilingReader(db),
  });

  const paddleBidWindowReader = new DrizzlePaddleBidWindowReader(db);
  const paddleService = new PaddleService(
    paddleRepo,
    lotRepo,
    cache,
    domainEventSink,
    (saleId, userId) => paddleBidWindowReader.hasRecentSelfServiceBid(saleId, userId),
  );

  const saleroomCheckInEligibility = new SaleroomCheckInEligibilityValidator(
    new DrizzleSaleRegistrationCheckInReader(db),
    legalEntityRepository,
    bidAuthority,
  );
  const saleroomCheckInService = new SaleroomCheckInService(
    saleroomCheckInRepo,
    saleroomCheckInEligibility,
    paddleService,
    domainEventSink,
  );

  return {
    bidAuthority,
    telephoneBidBookingService,
    salePaddleEnsurer,
    paddleService,
    saleroomCheckInService,
  };
}
