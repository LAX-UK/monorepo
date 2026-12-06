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
}

export interface TransferRequest {
  readonly amount: number;
  readonly destination: string;
  readonly sourceCharge: string;
  readonly transferGroup: string;
  readonly idempotencyKey: string;
}

export interface TransferCheckPort {
  /** Throws unless the key's account is in test mode. */
  assertTestMode(): Promise<void>;
  createConnectedAccount(idempotencyKey: string): Promise<{ id: string }>;
  /** A confirmed test charge whose funds are available straight away. */
  createCharge(amount: number, idempotencyKey: string): Promise<{ chargeId: string }>;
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
  /** GBP position of the platform, or of a connected account when an id is given. */
  balance(connectedAccountId?: string): Promise<MoneyPosition>;
  deleteConnectedAccount(accountId: string): Promise<void>;
}
