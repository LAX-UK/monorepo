import { PADDLE_NUMBER_MIN } from "@auction/validators";
import {
  type ISalePaddleAllocator,
  type ISalePaddleLedger,
  type SalePaddleAllocation,
  type SalePaddleAllocationInput,
  SalePaddleTakenError,
} from "../interfaces/sale-paddle-allocator.js";

/** Picks a fresh number up to this many times when a write loses a race. */
export const SALE_PADDLE_MAX_ATTEMPTS = 3;

/**
 * Chooses every paddle number. Under the sale's lock it keeps the number a registration holds,
 * or takes the staff-chosen one, or the bidder's last number if it is free, or the lowest number
 * the sale has never held. A number held at any time in a sale is never given to a second
 * registration there. The ledger's keys are the backstop for a writer that skips the lock.
 */
export class SalePaddleAllocator<Tx> implements ISalePaddleAllocator<Tx> {
  constructor(private readonly openLedger: (tx: Tx) => ISalePaddleLedger) {}

  async lockSale(tx: Tx, saleId: string): Promise<void> {
    await this.openLedger(tx).lockSale(saleId);
  }

  async allocate(tx: Tx, input: SalePaddleAllocationInput): Promise<SalePaddleAllocation> {
    const requested = input.requested ?? null;
    if (requested != null && (!Number.isInteger(requested) || requested < PADDLE_NUMBER_MIN)) {
      throw new RangeError(`Paddle number must be a whole number of at least ${PADDLE_NUMBER_MIN}`);
    }
    const ledger = this.openLedger(tx);
    await ledger.lockSale(input.saleId);
    for (let attempt = 1; attempt <= SALE_PADDLE_MAX_ATTEMPTS; attempt++) {
      try {
        return await ledger.attempt((scoped) => this.place(scoped, input, requested));
      } catch (error) {
        if (!ledger.isConflict(error)) throw error;
        // A number staff chose that was lost to a race is taken: a fresh pick would not help.
        if (requested != null) throw new SalePaddleTakenError();
      }
    }
    throw new SalePaddleTakenError();
  }

  async clear(tx: Tx, registrationId: string): Promise<void> {
    const ledger = this.openLedger(tx);
    const registration = await ledger.readRegistration(registrationId);
    if (!registration) return;
    await ledger.lockSale(registration.saleId);
    const current = (await ledger.readRegistration(registrationId))?.paddleNumber ?? null;
    if (current == null) return;
    await ledger.release(registration.saleId, current, "cleared");
    await ledger.setRegistrationPaddle(registrationId, null);
  }

  private async place(
    ledger: ISalePaddleLedger,
    input: SalePaddleAllocationInput,
    requested: number | null,
  ): Promise<SalePaddleAllocation> {
    const registration = await ledger.readRegistration(input.registrationId);
    if (!registration || registration.saleId !== input.saleId) {
      throw new Error("sale_paddle_registration_not_found");
    }
    const current = registration.paddleNumber;

    if (current != null && (requested == null || requested === current)) {
      await this.remember(ledger, registration, current);
      return { paddleNumber: current, outcome: "kept" };
    }

    const paddleNumber =
      requested != null
        ? await this.chooseRequested(ledger, input, requested)
        : await this.choose(ledger, input, registration.preferredPaddleNumber);

    if (current != null) await ledger.release(input.saleId, current, "changed");
    await ledger.hold(input.saleId, paddleNumber, input.registrationId);
    await ledger.setRegistrationPaddle(input.registrationId, paddleNumber);
    await this.remember(ledger, registration, paddleNumber);
    return { paddleNumber, outcome: current != null ? "changed" : "assigned" };
  }

  private async chooseRequested(
    ledger: ISalePaddleLedger,
    input: SalePaddleAllocationInput,
    requested: number,
  ): Promise<number> {
    if (!(await ledger.isAvailable(input.saleId, requested, input.registrationId))) {
      throw new SalePaddleTakenError();
    }
    return requested;
  }

  private async choose(
    ledger: ISalePaddleLedger,
    input: SalePaddleAllocationInput,
    preferred: number | null,
  ): Promise<number> {
    if (
      preferred != null &&
      preferred >= PADDLE_NUMBER_MIN &&
      (await ledger.isAvailable(input.saleId, preferred, input.registrationId))
    ) {
      return preferred;
    }
    return ledger.lowestAvailable(input.saleId, PADDLE_NUMBER_MIN, input.registrationId);
  }

  private async remember(
    ledger: ISalePaddleLedger,
    registration: { userId: string; preferredPaddleNumber: number | null },
    paddleNumber: number,
  ): Promise<void> {
    if (registration.preferredPaddleNumber === paddleNumber) return;
    await ledger.rememberPreferred(registration.userId, paddleNumber);
  }
}
