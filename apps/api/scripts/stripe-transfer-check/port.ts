/** What the check needs from Stripe. The SDK adapter implements it; tests use a fake. */

export interface MoneyPosition {
  readonly available: number;
  readonly pending: number;
}

export interface TransferView {
  readonly id: string;
  readonly amount: number;
  readonly amountReversed: number;
  readonly reversed: boolean;
  readonly transferGroup: string | null;
  readonly sourceTransaction: string | null;
  readonly destinationPayment: string | null;
}

export interface TransferRequest {
  readonly amount: number;
  readonly destination: string;
  readonly sourceCharge: string;
  readonly transferGroup: string;
  readonly idempotencyKey: string;
}

/** "available": funds usable at once. "pending": a plain test card, funds settle days later. */
export type ChargeFunds = "available" | "pending";

export interface ChargeRequest {
  readonly amount: number;
  readonly funds: ChargeFunds;
  readonly idempotencyKey: string;
}

export interface TransferCheckPort {
  /** Resolves "test" only when Stripe says the key is in test mode; throws for anything else. */
  assertTestMode(): Promise<"test">;
  createConnectedAccount(idempotencyKey: string): Promise<{ id: string }>;
  /** The status of the account's transfers capability ("active", "pending", ...). */
  transfersCapability(accountId: string): Promise<string>;
  createCharge(request: ChargeRequest): Promise<{ chargeId: string }>;
  refundCharge(
    chargeId: string,
    amount: number,
    idempotencyKey: string,
  ): Promise<{ status: string }>;
  createTransfer(request: TransferRequest): Promise<TransferView>;
  reverseTransfer(
    transferId: string,
    amount: number,
    idempotencyKey: string,
  ): Promise<{ amount: number }>;
  getTransfer(transferId: string): Promise<TransferView>;
  /** Every transfer sent to the account, however it was created. */
  listTransfers(destinationAccountId: string): Promise<TransferView[]>;
  /** GBP position of the platform, or of a connected account when an id is given. */
  balance(connectedAccountId?: string): Promise<MoneyPosition>;
  deleteConnectedAccount(accountId: string): Promise<void>;
}
