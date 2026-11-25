import {
  AmlBidGate,
  BidAuthorityService,
  BidEligibilityService,
  BidIdentityEligibilityGate,
  BidderRoleGate,
  BidderSuspensionGate,
  BiddingLimitGate,
  type IBidAuthority,
  type IBidEligibility,
  type IBidIdentityEligibilityGate,
  type IBiddingLimitGate,
  type IKycThresholdGate,
  KycBidGate,
  NoOpKycBidGate,
  OperatorPlacementPolicy,
  SaleRegistrationBidGate,
  isKycBidEnforcementEnabled,
} from "@auction/bidding-runtime";
import type { Database } from "@auction/db";
import { resolveStrictBidEligibilityRollout } from "@auction/domain";
import type { IAmlHoldStore } from "@auction/persistence/interfaces";
import {
  DrizzleAmlHoldStore,
  DrizzleBidActorEligibilityReader,
  DrizzleBidBidderRoleReader,
  DrizzleBidLotRulesReader,
  DrizzleBidMembershipReader,
  DrizzleBiddingExposureReader,
  DrizzleBuyerAgentAuthorisationReader,
  DrizzleKycRepository,
  DrizzleOperatorPlacementReader,
  DrizzleOrganisationBiddingLimitRepository,
  DrizzleSaleRegistrationBidReader,
  DrizzleUserSuspensionChecker,
} from "@auction/persistence/repositories";
import { WorkerKycThresholdGate } from "../compliance/worker-kyc-threshold-gate.js";
import type { WorkerEnv } from "../env.js";

export type CreateWorkerBidEligibilityInput = {
  db: Database;
  env: Pick<WorkerEnv, "KYC_THRESHOLD_AMOUNT" | "ABSENTEE_REPLAY_OWNER"> &
    Partial<Pick<WorkerEnv, "STRICT_BID_ELIGIBILITY_ENABLED" | "APP_ENV">>;
  amlHoldStore?: IAmlHoldStore;
  kycThresholdGate?: IKycThresholdGate;
  identityEligibilityGate?: IBidIdentityEligibilityGate;
  bidAuthority?: IBidAuthority;
  biddingLimitGate?: IBiddingLimitGate;
};

export function isWorkerBidKycEnforcementActive(
  env: Pick<WorkerEnv, "KYC_THRESHOLD_AMOUNT" | "ABSENTEE_REPLAY_OWNER">,
): boolean {
  if (env.ABSENTEE_REPLAY_OWNER === "worker") {
    return isKycBidEnforcementEnabled(env.KYC_THRESHOLD_AMOUNT);
  }
  return false;
}

/** Per-lot limits, buyer-agent totals and organisation limits, as the API applies them. */
export function createWorkerBiddingLimitGate(db: Database): IBiddingLimitGate {
  const exposure = new DrizzleBiddingExposureReader(db);
  return new BiddingLimitGate({
    organisationLimits: new DrizzleOrganisationBiddingLimitRepository(db),
    exposure,
    lock: exposure,
  });
}

export function createWorkerBidAuthority(db: Database): IBidAuthority {
  return new BidAuthorityService(
    new DrizzleBidMembershipReader(db),
    new DrizzleBuyerAgentAuthorisationReader(db),
  );
}

export function createWorkerBidEligibility(
  input: CreateWorkerBidEligibilityInput,
): IBidEligibility {
  const { db, env } = input;
  const operatorReader = new DrizzleOperatorPlacementReader(db);
  const amlHoldStore = input.amlHoldStore ?? new DrizzleAmlHoldStore(db);
  const identityEligibilityGate =
    input.identityEligibilityGate ??
    createWorkerBidIdentityEligibilityGate(db, env, input.kycThresholdGate);

  return new BidEligibilityService(
    identityEligibilityGate,
    new AmlBidGate(amlHoldStore),
    new DrizzleBidLotRulesReader(db),
    input.bidAuthority ?? createWorkerBidAuthority(db),
    new OperatorPlacementPolicy(operatorReader),
    new SaleRegistrationBidGate(new DrizzleSaleRegistrationBidReader(db)),
    new BidderRoleGate(new DrizzleBidBidderRoleReader(db)),
    new BidderSuspensionGate(new DrizzleUserSuspensionChecker(db)),
    input.biddingLimitGate ?? createWorkerBiddingLimitGate(db),
  );
}

export function createWorkerBidIdentityEligibilityGate(
  db: Database,
  env: Pick<WorkerEnv, "KYC_THRESHOLD_AMOUNT" | "ABSENTEE_REPLAY_OWNER"> &
    Partial<Pick<WorkerEnv, "STRICT_BID_ELIGIBILITY_ENABLED" | "APP_ENV">>,
  kycThresholdGate?: IKycThresholdGate,
): IBidIdentityEligibilityGate {
  const thresholdService =
    kycThresholdGate ??
    (isWorkerBidKycEnforcementActive(env)
      ? new WorkerKycThresholdGate(new DrizzleKycRepository(db), env.KYC_THRESHOLD_AMOUNT)
      : null);
  const thresholdGate = thresholdService ? new KycBidGate(thresholdService) : new NoOpKycBidGate();
  const enabled = resolveStrictBidEligibilityRollout({
    appEnv: env.APP_ENV,
    enabled: env.STRICT_BID_ELIGIBILITY_ENABLED,
  });
  return new BidIdentityEligibilityGate(
    new DrizzleBidActorEligibilityReader(db),
    thresholdGate,
    enabled,
  );
}
