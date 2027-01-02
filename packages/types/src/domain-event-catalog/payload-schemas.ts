import { z } from "zod";

/** Default v1 payload when no stricter contract is frozen yet. */
export const looseDomainEventPayloadV1 = z.record(z.string(), z.unknown());
export const emptyDomainEventPayloadV1 = z.object({}).strict();
const rfc3339Timestamp = z.string().datetime({ offset: true });

/** A staff suspension: why, and whether it was one of a bulk action. The actor is the event's. */
export const bidUserSuspendedPayloadSchemaV1 = z
  .object({
    reason: z.string().min(1).max(500),
    bulk: z.boolean(),
    /** Sign-ins ended by the suspension; absent when the person could not be signed out. */
    sessionsEnded: z.number().int().nonnegative().optional(),
  })
  .strict();

export const bidUserUnsuspendedPayloadSchemaV1 = z.object({ bulk: z.boolean() }).strict();

/** A staff rename of a person: the name before and after. The actor is the event's. */
export const bidUserRenamedByStaffPayloadSchemaV1 = z
  .object({ previousName: z.string().max(200), name: z.string().min(1).max(200) })
  .strict();

/** Lot fields whose staff edits are recorded. Ids and numbers; nothing that names a person. */
export const LOT_STAFF_EDIT_FIELDS = [
  "title",
  "auctionType",
  "startingPrice",
  "reservePrice",
  "buyNowPrice",
  "buyerPremiumRate",
  "minBidIncrement",
  "autoBidEnabled",
  "autoBidStepMin",
  "autoBidStepMax",
  "dutchDecrementAmount",
  "dutchDecrementIntervalMs",
  "startTime",
  "endTime",
  "saleId",
  "lotNumber",
  "sellerId",
  "sellerLegalEntityId",
  "artistId",
  "estimateLow",
  "estimateHigh",
  "estimateCurrency",
] as const;

/** Sale fields whose staff edits are recorded. */
export const SALE_STAFF_EDIT_FIELDS = [
  "title",
  "deliveryMode",
  "allowOnlineBidsBeforeGoLive",
  "isTest",
  "timeZone",
  "startTime",
  "endTime",
  "previewStartTime",
  "buyerPremiumRate",
  "buyerPremiumTiers",
  "venueId",
  "streamUrl",
  "heroPresentation",
] as const;

/** A recorded value: money and dates as strings, never a float. */
const staffEditValueSchema = z.union([z.string().max(500), z.number(), z.boolean(), z.null()]);

/** Fields whose recorded value is longer than a plain one, with the length they may reach. */
export const STAFF_EDIT_LONG_VALUE_MAX: Readonly<Record<string, number>> = {
  // The premium bands as one canonical JSON string.
  buyerPremiumTiers: 2000,
};

function staffEditChangeSchema(field: string) {
  const max = STAFF_EDIT_LONG_VALUE_MAX[field];
  const value = max
    ? z.union([z.string().max(max), z.number(), z.boolean(), z.null()])
    : staffEditValueSchema;
  return z.object({ from: value, to: value }).strict();
}

function staffEditChangesSchema(fields: readonly string[]) {
  const shape: Record<string, z.ZodOptional<ReturnType<typeof staffEditChangeSchema>>> = {};
  for (const field of fields) shape[field] = staffEditChangeSchema(field).optional();
  return z
    .object({ changes: z.object(shape).strict() })
    .strict()
    .refine((p) => Object.keys(p.changes).length > 0, "At least one change");
}

/** A staff edit of a lot: each field that changed, with its value before and after. */
export const lotUpdatedByStaffPayloadSchemaV1 = staffEditChangesSchema(LOT_STAFF_EDIT_FIELDS);

/** A staff edit of a sale: each field that changed, with its value before and after. */
export const saleUpdatedByStaffPayloadSchemaV1 = staffEditChangesSchema(SALE_STAFF_EDIT_FIELDS);

export const userRegisteredPayloadSchemaV1 = z.object({
  userId: z.string(),
  email: z.string(),
  name: z.string(),
  // "import" appears only in stored events written by an earlier legacy user import; emitters never produce it.
  source: z.enum(["credential", "google", "apple", "backfill", "import"]),
  image: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  emailVerified: z.boolean().optional(),
  createdAt: rfc3339Timestamp.optional(),
});

export const userProfileUpdatedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  email: z.string().email().optional(),
  name: z.string().optional(),
  phone: z.string().nullable().optional(),
  image: z.string().nullable().optional(),
  /**
   * True when `email` is a newly verified address (an email change both inboxes confirmed). Shop
   * attaches a guest's orders and enquiries to the account only on a verified address.
   */
  emailVerified: z.boolean().optional(),
  updatedAt: rfc3339Timestamp,
});

export const userDeletionRequestedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  requestedAt: rfc3339Timestamp,
});

export const userDeletionCancelledPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  cancelledAt: rfc3339Timestamp,
});

export const userDeletionHeldPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  heldAt: rfc3339Timestamp,
  reasons: z
    .array(
      z.object({
        code: z.string().min(1).max(100),
        message: z.string().min(1).max(300),
        href: z.string().url().nullable(),
      }),
    )
    .max(50),
});

export const userIdentityDisabledPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  disabledAt: rfc3339Timestamp,
  reason: z.string().optional(),
});

export const userIdentityEnabledPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  enabledAt: rfc3339Timestamp,
});

export const userIdentityMergedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  retiredSubjectId: z.string(),
  mergedAt: rfc3339Timestamp,
});

export const userIdentityDeletedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  deletedAt: rfc3339Timestamp,
});

export const subjectDataExportRequestedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  exportId: z.string().min(1),
});

export const userSessionRevokedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  sessionId: z.string().optional(),
  revokedAt: rfc3339Timestamp,
});

export const userCredentialChangedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  credentialType: z.literal("password"),
  changeType: z.enum(["create", "update", "revoke", "delete"]),
  changedAt: rfc3339Timestamp,
});

export const userSignInMethodUnlinkedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  provider: z.enum(["google", "apple"]),
  unlinkedAt: rfc3339Timestamp,
});

export const userSignInMethodAddedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  method: z.enum(["google", "apple", "passkey"]),
  addedAt: rfc3339Timestamp,
});

export const userSignInMethodRemovedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  method: z.enum(["google", "apple", "passkey"]),
  removedAt: rfc3339Timestamp,
});

export const userUnconfirmedPasswordRemovedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  provider: z.enum(["google", "apple"]),
  removedAt: rfc3339Timestamp,
});

export const userSocialLinkRefusedStaffPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  provider: z.enum(["google", "apple"]),
  attempt: z.enum(["link", "sign_in"]),
  refusedAt: rfc3339Timestamp,
});

export const userLaxAuctionsJoinedPayloadSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  subjectId: z.string(),
  joinedAt: rfc3339Timestamp,
});

export const userEmailVerifiedPayloadSchemaV1 = z.object({
  userId: z.string(),
  email: z.string(),
  verifiedAt: rfc3339Timestamp,
});

export const bidFirstForUserPayloadSchemaV1 = z.object({
  bidId: z.string().uuid(),
  lotId: z.string().uuid(),
  userId: z.string(),
  amountCents: z.number().int().nonnegative(),
  placedAt: rfc3339Timestamp,
});

export const bidOutbidPayloadSchemaV1 = z.object({
  previousBidId: z.string().uuid(),
  lotId: z.string().uuid(),
  userId: z.string(),
  newHighAmountCents: z.number().int().nonnegative(),
});

const moneyMajorString = z.string().regex(/^\d+(\.\d{1,2})?$/);

/**
 * A bid staff placed on a client's behalf (saleroom paddle or telephone line) that a limit
 * refused. Audit only: which limit, how much it allows and what was asked; the clerk is the
 * actor and the lot the aggregate. No names or contact details.
 *
 * - `request_key` is the bid request's idempotency key. A transport retry of the same request
 *   carries the same key, so readers count distinct keys, not rows.
 * - A limit shared across lots (the organisation's own limit, or a buyer agent's total
 *   authorisation) is never recorded, only the room left on this lot (`available`): the total,
 *   and the exposure it implies across the bidder's other lots and sales, are not needed to audit
 *   the refusal.
 */
export const bidStaffBidRefusedAtLimitPayloadSchemaV1 = z
  .object({
    channel: z.enum(["saleroom", "telephone"]),
    limit_kind: z.enum([
      "paddle",
      "telephone",
      "registration",
      "ceiling",
      "per_lot",
      "authorisation_total",
      "organisation",
    ]),
    limit: moneyMajorString.optional(),
    available: moneyMajorString.optional(),
    amount: moneyMajorString,
    sale_id: z.string().min(1),
    lot_id: z.string().min(1),
    bidder_user_id: z.string().min(1),
    request_key: z.string().min(1).max(256),
    paddle_number: z.number().int().positive().optional(),
    telephone_booking_id: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((payload, ctx) => {
    if (payload.limit_kind === "organisation" || payload.limit_kind === "authorisation_total") {
      if (payload.limit !== undefined) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["limit"],
          message: "A limit shared across lots is not recorded; record the room left",
        });
      }
      if (payload.available === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["available"], message: "Required" });
      }
    } else if (payload.limit === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["limit"], message: "Required" });
    }
  });

/**
 * A large amount that was confirmed with a token and let through, on any channel. Audit only:
 * what was confirmed and what it was measured against. The bidder is the actor on a web bid, the
 * clerk on a staff channel (and then `clerk_user_id` says so and `bidder_user_id` names the
 * bidder the amount was confirmed for). No names or contact details.
 */
export const bidLargeBidConfirmedPayloadSchemaV1 = z
  .object({
    channel: z.enum(["web", "auto_bid", "absentee", "telephone", "saleroom"]),
    amount: moneyMajorString,
    reference: moneyMajorString,
    reference_kind: z.enum(["estimate_high", "next_bid"]),
    lot_id: z.string().min(1),
    clerk_user_id: z.string().min(1).optional(),
    bidder_user_id: z.string().min(1).optional(),
  })
  .strict();

/**
 * A maximum above the lot's bid ceiling that was bid at the ceiling instead (the proxy cap or the
 * absentee replay). It is the audit record, and the bidder is told once per maximum by the
 * notification fanout (`bid_amount_capped`).
 */
export const bidAmountCappedAtCeilingPayloadSchemaV1 = z
  .object({
    channel: z.enum(["web", "auto_bid", "absentee", "telephone", "saleroom"]),
    /** The maximum the bidder left. */
    amount: moneyMajorString,
    ceiling: moneyMajorString,
    lot_id: z.string().min(1),
    bidder_user_id: z.string().min(1),
  })
  .strict();

/**
 * An invoice held back because the lot's hammer is above its effective bid ceiling. Audit only: it
 * is recorded once per lot, hammer and ceiling, and staff follow it up from the finance inbox.
 */
export const bidInvoiceRefusedAboveCeilingPayloadSchemaV1 = z
  .object({
    lot_id: z.string().min(1),
    hammer: moneyMajorString,
    ceiling: moneyMajorString,
  })
  .strict();

export const bidLotWonPayloadSchemaV1 = z.object({
  lotId: z.string().uuid(),
  userId: z.string(),
  winningBidId: z.string().uuid(),
  amountCents: z.number().int().nonnegative(),
  endedAt: rfc3339Timestamp,
});

export const amlScreeningPayloadSchemaV1 = z.object({
  screeningId: z.string(),
  userId: z.string(),
  providerSessionId: z.string().optional(),
  outcome: z.string(),
  matchStatus: z.string().optional(),
  monitorStatus: z.string().optional(),
  totalHits: z.number().optional(),
  categories: z.array(z.string()).optional(),
  reasons: z.array(z.string()).optional(),
});

export const sourceOfFundsRequiredPayloadSchemaV1 = z.object({
  sourceOfFundsId: z.string(),
  userId: z.string(),
  trigger: z.string(),
  thresholdAmount: z.string(),
  exposureAmount: z.string(),
  currency: z.string(),
});

export const sourceOfFundsReviewedPayloadSchemaV1 = z.object({
  sourceOfFundsId: z.string(),
  userId: z.string(),
  status: z.string(),
  trigger: z.string(),
});
