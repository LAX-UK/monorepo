import {
  type IBidAuthority,
  type IBidIdentityEligibilityGate,
  bidAuthorityError,
  checkBookingLimitCeiling,
} from "@auction/bidding-runtime";
import { bidExceedsAuthority } from "@auction/domain";
import type {
  IBidCeilingReader,
  ITelephoneBookingUserPhoneReader,
} from "@auction/persistence/interfaces";
import type { ITelephoneBidBookingRepository } from "@auction/persistence/interfaces";
import type { ILegalEntityRepository } from "@auction/persistence/interfaces";
import type { ILotRepository, ISaleRepository } from "@auction/persistence/interfaces";
import type { TelephoneBidBooking } from "@auction/types";
import { isSaleroomDeliveryMode } from "@auction/validators";
import { type Result, err, ok } from "neverthrow";
import {
  buyerEntityCanBid,
  organisationBidRefusalMessage,
} from "../../lib/buyer-entity-bid-eligibility.js";
import type { IAmlHoldStore } from "../aml/ports.js";
import type { TelephoneBidBookingServiceError } from "../interfaces/telephone-bid-booking-service-errors.js";

export const EDITABLE_LOT_STATUSES = ["requested", "confirmed"] as const;

export function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: unknown }).code === "23505";
}

export function telephoneBookingErr(
  message: string,
  status: number,
  code?: string,
): Result<never, TelephoneBidBookingServiceError> {
  return err({ message, status, ...(code ? { code } : {}) });
}

export type TelephoneBookingValidationDeps = {
  repo: ITelephoneBidBookingRepository;
  legalEntityRepository: ILegalEntityRepository;
  bidAuthority: IBidAuthority;
  identityEligibilityGate: IBidIdentityEligibilityGate | null;
  amlHoldStore: IAmlHoldStore | null;
  saleRepo: ISaleRepository;
  lotRepo: ILotRepository;
  userPhoneReader: ITelephoneBookingUserPhoneReader;
  /** `null` skips the ceiling check (tests that do not exercise it). */
  ceilings: IBidCeilingReader | null;
};

export async function assertBuyerEligible(
  deps: TelephoneBookingValidationDeps,
  userId: string,
): Promise<Result<void, TelephoneBidBookingServiceError>> {
  if (deps.identityEligibilityGate) {
    const identity = await deps.identityEligibilityGate.assertSelfServiceEligible(userId);
    if (identity.isErr()) {
      const { status, code } = identity.error;
      return telephoneBookingErr(
        code === "email_not_verified"
          ? "Verify your email before requesting a telephone line"
          : "Complete identity verification before requesting a telephone line",
        status,
        code,
      );
    }
  }
  if (deps.amlHoldStore) {
    const hold = await deps.amlHoldStore.getHold(userId);
    if (hold?.status === "blocked") {
      return telephoneBookingErr(
        "Request is suspended pending compliance review",
        403,
        "aml_blocked",
      );
    }
  }
  return ok(undefined);
}

export async function assertOnsiteSaleOpen(
  deps: TelephoneBookingValidationDeps,
  saleId: string,
): Promise<Result<{ deliveryMode: string; status: string }, TelephoneBidBookingServiceError>> {
  const saleRow = await deps.saleRepo.findById(saleId);
  if (!saleRow) {
    return telephoneBookingErr("Sale not found", 404);
  }
  if (!isSaleroomDeliveryMode(saleRow.deliveryMode)) {
    return telephoneBookingErr(
      "Telephone bidding is only available for sales held in the room",
      400,
      "onsite_sale_required",
    );
  }
  if (saleRow.status !== "scheduled" && saleRow.status !== "active") {
    return telephoneBookingErr(
      "This sale is not open for telephone requests",
      400,
      "sale_not_open",
    );
  }
  return ok({ deliveryMode: saleRow.deliveryMode, status: saleRow.status });
}

/**
 * The caller may bid for the legal entity in this sale (the shared bid authority), and an
 * `authorizedMax` stays within a buyer agent's authorisation limit.
 */
export async function assertCanBidFor(
  deps: TelephoneBookingValidationDeps,
  input: {
    userId: string;
    buyerLegalEntityId: string;
    saleId: string;
    authorizedMax?: number;
  },
): Promise<Result<void, TelephoneBidBookingServiceError>> {
  const authority = await deps.bidAuthority.resolve({
    userId: input.userId,
    legalEntityId: input.buyerLegalEntityId,
    saleId: input.saleId,
  });
  if (!authority.allowed) {
    const { message, status, code } = bidAuthorityError(authority.reason);
    return telephoneBookingErr(message, status, code);
  }
  if (input.authorizedMax != null && bidExceedsAuthority(authority, input.authorizedMax)) {
    return telephoneBookingErr(
      "The maximum is above your buyer agent authorisation limit",
      403,
      "bid_limit_exceeded",
    );
  }
  const buyerLegalEntityId = input.buyerLegalEntityId;
  const entity = await deps.legalEntityRepository.findById(buyerLegalEntityId);
  if (!entity) {
    return telephoneBookingErr("Legal entity not found", 404);
  }
  if (!buyerEntityCanBid(entity.status)) {
    return telephoneBookingErr(
      organisationBidRefusalMessage(entity.status) ?? "Legal entity is not authorised",
      403,
      "entity_not_authorised",
    );
  }
  return ok(undefined);
}

export async function resolveProfilePhone(
  deps: TelephoneBookingValidationDeps,
  userId: string,
): Promise<Result<string, TelephoneBidBookingServiceError>> {
  const row = await deps.userPhoneReader.findByUserId(userId);
  const phone = row?.phoneNumber?.trim();
  if (!phone) {
    return telephoneBookingErr(
      "Add a mobile number to your profile before requesting a telephone line",
      400,
      "profile_phone_required",
    );
  }
  if (!row?.phoneNumberVerified) {
    return telephoneBookingErr(
      "Verify your mobile number before requesting a telephone line",
      400,
      "profile_phone_unverified",
    );
  }
  return ok(phone);
}

export async function validateLotIds(
  deps: TelephoneBookingValidationDeps,
  saleId: string,
  lotIds: string[],
): Promise<Result<void, TelephoneBidBookingServiceError>> {
  if (lotIds.length === 0) return ok(undefined);
  const rows = await deps.lotRepo.findByIds(lotIds);
  const valid = rows.filter((lot) => lot.saleId === saleId && lot.deletedAt == null);
  if (valid.length !== lotIds.length) {
    return telephoneBookingErr(
      "One or more lots do not belong to this sale",
      400,
      "invalid_lot_ids",
    );
  }
  return ok(undefined);
}

export async function getBookingOrErr(
  deps: TelephoneBookingValidationDeps,
  bookingId: string,
): Promise<Result<TelephoneBidBooking, TelephoneBidBookingServiceError>> {
  const booking = await deps.repo.findById(bookingId);
  if (!booking) {
    return telephoneBookingErr("Telephone booking not found", 404, "booking_not_found");
  }
  return ok(booking);
}

export async function getBookingForSaleOrErr(
  deps: TelephoneBookingValidationDeps,
  bookingId: string,
  saleId: string,
): Promise<Result<TelephoneBidBooking, TelephoneBidBookingServiceError>> {
  const found = await getBookingOrErr(deps, bookingId);
  if (found.isErr()) return found;
  if (found.value.saleId !== saleId) {
    return telephoneBookingErr("Telephone booking does not belong to this sale", 400);
  }
  return found;
}

const POUNDS = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  maximumFractionDigits: 2,
});

function pounds(amount: string): string {
  const value = Number.parseFloat(amount);
  return POUNDS.format(value).replace(/\.00$/, "");
}

/** Where a booking's limit applies: one lot, several lots, or the whole sale (no lots named). */
function bookingScope(lotCount: number): {
  bidder: string;
  staff: (amount: string, ceiling: string) => string;
} {
  if (lotCount === 0) {
    return {
      bidder: "in this sale",
      staff: (amount, ceiling) =>
        `${amount} is over the highest bid ceiling in this sale, ${ceiling}. A sales manager can raise it in the sale's or a lot's bidding settings.`,
    };
  }
  if (lotCount === 1) {
    return {
      bidder: "on this lot",
      staff: (amount, ceiling) =>
        `${amount} is over this lot's bid ceiling of ${ceiling}. A sales manager can raise it in the lot's bidding settings.`,
    };
  }
  return {
    bidder: "on these lots",
    staff: (amount, ceiling) =>
      `${amount} is over the highest bid ceiling of these lots, ${ceiling}. A sales manager can raise it in the lots' bidding settings.`,
  };
}

/**
 * A telephone booking's maximum may not be above the bid ceiling of the lots it covers (the lots
 * of interest, or every lot of the sale when none are named). The decision is the one a bid gets:
 * the ceiling reader and `decideBidAmount`. The bidder sees the bidder refusal copy from the
 * bid-limits design; staff (client services) see the clerk copy, which says who can raise the
 * ceiling. Both name the scope: this lot, these lots, or this sale.
 */
export async function assertBookingLimitWithinCeiling(
  deps: TelephoneBookingValidationDeps,
  input: {
    saleId: string;
    lotIds: readonly string[];
    amount: number;
    audience?: "bidder" | "staff";
  },
): Promise<Result<void, TelephoneBidBookingServiceError>> {
  if (!deps.ceilings) return ok(undefined);
  const rows =
    input.lotIds.length > 0
      ? await deps.lotRepo.findByIds([...input.lotIds])
      : await deps.lotRepo.findBySaleId(input.saleId);
  const lots = rows.filter((lot) => lot.saleId === input.saleId && lot.deletedAt == null);
  const refusal = await checkBookingLimitCeiling(deps.ceilings, {
    lots,
    amount: input.amount,
  });
  if (!refusal) return ok(undefined);
  const ceiling = refusal.details?.ceiling ?? "";
  const highest = refusal.details?.maxAllowed ?? ceiling;
  const scope = bookingScope(input.lotIds.length);
  const message =
    input.audience === "staff"
      ? scope.staff(
          pounds(String(input.amount)),
          pounds(input.lotIds.length === 1 ? ceiling : highest),
        )
      : `This amount is too high to bid online. lax bid accepts bids up to ${pounds(ceiling)} ${scope.bidder}. The highest you can set is ${pounds(highest)}. To bid more, contact client services.`;
  return err({
    message,
    status: refusal.status,
    code: refusal.code ?? "bid_above_ceiling",
    ...(refusal.details ? { details: refusal.details } : {}),
  });
}
