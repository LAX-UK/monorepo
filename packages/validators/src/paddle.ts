import { z } from "zod";
import { coercedBidMoneyAmount, largeBidConfirmationField } from "./bid-amount.js";

export const PADDLE_NUMBER_MIN = 100;
/** Five digits, what a paddle card and the room's paper sheets hold. The database enforces it too. */
export const PADDLE_NUMBER_MAX = 99999;

export const PADDLE_NUMBER_RANGE_MESSAGE = `Paddle number must be a whole number from ${PADDLE_NUMBER_MIN} to ${PADDLE_NUMBER_MAX}`;

/** A paddle number staff type or send: whole, from the minimum to the maximum. */
export const paddleNumberSchema = z.coerce
  .number()
  .int(PADDLE_NUMBER_RANGE_MESSAGE)
  .min(PADDLE_NUMBER_MIN, PADDLE_NUMBER_RANGE_MESSAGE)
  .max(PADDLE_NUMBER_MAX, PADDLE_NUMBER_RANGE_MESSAGE);

export const adminPaddleChangeBodySchema = z.object({
  paddleNumber: paddleNumberSchema.optional(),
});

export type AdminPaddleChangeBody = z.infer<typeof adminPaddleChangeBodySchema>;

export const adminPaddleRegistrationParamsSchema = z.object({
  saleId: z.string().uuid(),
  registrationId: z.string().uuid(),
});

export type AdminPaddleRegistrationParams = z.infer<typeof adminPaddleRegistrationParamsSchema>;

export const adminSalePaddleRosterParamsSchema = z.object({
  saleId: z.string().uuid(),
});

export type AdminSalePaddleRosterParams = z.infer<typeof adminSalePaddleRosterParamsSchema>;

/**
 * The idempotency key of a bid staff place for a client (paddle or telephone), whether it comes in
 * the body or in the `Idempotency-Key` header. The same 8–128 rule applies to both, so a key the
 * API accepts always fits the refusal audit row's `request_key`.
 */
export const staffBidIdempotencyKeySchema = z.string().min(8).max(128);

/** The `Idempotency-Key` header on the staff bid routes (Hono lower-cases header names). */
export const staffBidIdempotencyHeaderSchema = z.object({
  "idempotency-key": staffBidIdempotencyKeySchema.optional(),
});

export const adminPaddlePlaceBidBodySchema = z.object({
  saleId: z.string().uuid(),
  lotId: z.string().uuid(),
  paddleNumber: paddleNumberSchema,
  amount: coercedBidMoneyAmount,
  maxAutoBidAmount: coercedBidMoneyAmount.optional(),
  largeBidConfirmation: largeBidConfirmationField,
  idempotencyKey: staffBidIdempotencyKeySchema.optional(),
});

export type AdminPaddlePlaceBidBody = z.infer<typeof adminPaddlePlaceBidBodySchema>;
