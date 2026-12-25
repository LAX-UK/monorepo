import {
  type IBidAuthority,
  type IBidIdentityEligibilityGate,
  type ISalePaddleEnsurer,
  NO_SALE_PADDLE_ENSURER,
} from "@auction/bidding-runtime";
import type {
  IBidCeilingReader,
  ITelephoneBookingUserPhoneReader,
} from "@auction/persistence/interfaces";
import type { ITelephoneBidBookingDetailReader } from "@auction/persistence/interfaces";
import type { ITelephoneBidBookingRepository } from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { ILotRepository, ISaleRepository } from "@auction/persistence/interfaces";
import type { IAmlHoldStore } from "../aml/ports.js";
import type { IDomainEventSink } from "../domain-event-sink.js";
import type { ITelephoneBookingNotifier } from "../interfaces/telephone-booking-notifier.js";
import type { TelephoneBookingEventsDeps } from "./telephone-booking-events.js";
import type { TelephoneBookingValidationDeps } from "./telephone-booking-validation.js";

export type TelephoneBidBookingContext = {
  repo: ITelephoneBidBookingRepository;
  detailReader: ITelephoneBidBookingDetailReader;
  validationDeps: TelephoneBookingValidationDeps;
  eventsDeps: TelephoneBookingEventsDeps;
  /** Gives a bidder who needs no registration their sale paddle when they request a line. */
  paddles: ISalePaddleEnsurer;
};

export function createTelephoneBidBookingContext(input: {
  repo: ITelephoneBidBookingRepository;
  detailReader: ITelephoneBidBookingDetailReader;
  saleRepo: ISaleRepository;
  lotRepo: ILotRepository;
  userPhoneReader: ITelephoneBookingUserPhoneReader;
  legalEntityRepository: ILegalEntityRepository;
  bidAuthority: IBidAuthority;
  identityEligibilityGate: IBidIdentityEligibilityGate | null;
  amlHoldStore: IAmlHoldStore | null;
  domainEventSink: IDomainEventSink | null;
  notifier: ITelephoneBookingNotifier | null;
  paddles?: ISalePaddleEnsurer | null;
  ceilings?: IBidCeilingReader | null;
}): TelephoneBidBookingContext {
  return {
    paddles: input.paddles ?? NO_SALE_PADDLE_ENSURER,
    repo: input.repo,
    detailReader: input.detailReader,
    validationDeps: {
      repo: input.repo,
      legalEntityRepository: input.legalEntityRepository,
      bidAuthority: input.bidAuthority,
      identityEligibilityGate: input.identityEligibilityGate,
      amlHoldStore: input.amlHoldStore,
      saleRepo: input.saleRepo,
      lotRepo: input.lotRepo,
      userPhoneReader: input.userPhoneReader,
      ceilings: input.ceilings ?? null,
    },
    eventsDeps: {
      domainEventSink: input.domainEventSink,
      notifier: input.notifier,
    },
  };
}
