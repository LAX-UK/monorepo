import {
  PADDLE_NUMBER_MAX,
  PADDLE_NUMBER_MIN,
  PADDLE_NUMBER_RANGE_MESSAGE,
} from "@auction/validators";
import {
  type ISalePaddleAllocator,
  type ISalePaddleLedger,
  type SalePaddleAllocation,
  type SalePaddleAllocationInput,
  SalePaddleExhaustedError,
  SalePaddleRegistrationNotFoundError,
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

  async tryLockSale(tx: Tx, saleId: string): Promise<boolean> {
    return this.openLedger(tx).tryLockSale(saleId);
  }

  async allocate(tx: Tx, input: SalePaddleAllocationInput): Promise<SalePaddleAllocation> {
    const requested = input.requested ?? null;
    if (
      requested != null &&
      (!Number.isInteger(requested) ||
        requested < PADDLE_NUMBER_MIN ||
        requested > PADDLE_NUMBER_MAX)
    ) {
      throw new RangeError(PADDLE_NUMBER_RANGE_MESSAGE);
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
    await ledger.reconcile(registration.saleId);
    const current = (await ledger.readRegistration(registrationId))?.paddleNumber ?? null;
    if (current == null) return;
    await ledger.releaseRegistration(registrationId, "cleared");
    await ledger.setRegistrationPaddle(registrationId, null);
  }

  private async place(
    ledger: ISalePaddleLedger,
    input: SalePaddleAllocationInput,
    requested: number | null,
  ): Promise<SalePaddleAllocation> {
    // The previous release writes registrations without the ledger: catch the ledger up first.
    await ledger.reconcile(input.saleId);
    const registration = await ledger.readRegistration(input.registrationId);
    if (!registration || registration.saleId !== input.saleId) {
      throw new SalePaddleRegistrationNotFoundError();
    }
    const current = registration.paddleNumber;

    const replacing = current != null && requested == null && input.replaceCurrent === true;
    if (current != null && !replacing && (requested == null || requested === current)) {
      await this.remember(ledger, registration, current);
      return { paddleNumber: current, outcome: "kept" };
    }

    let paddleNumber: number;
    if (requested != null) {
      // A staff change never goes back to a number the registration gave up: staff are told it is not used again.
      const isChange = input.replaceCurrent === true;
      paddleNumber = await this.chooseRequested(ledger, input, requested, isChange);
    } else if (replacing) paddleNumber = await this.chooseNew(ledger, input);
    else paddleNumber = await this.choose(ledger, input, registration.preferredPaddleNumber);

    await ledger.releaseRegistration(input.registrationId, "changed");
    await ledger.hold(input.saleId, paddleNumber, input.registrationId);
    await ledger.setRegistrationPaddle(input.registrationId, paddleNumber);
    await this.remember(ledger, registration, paddleNumber);
    return { paddleNumber, outcome: current != null ? "changed" : "assigned" };
  }

  private async chooseRequested(
    ledger: ISalePaddleLedger,
    input: SalePaddleAllocationInput,
    requested: number,
    isChange: boolean,
  ): Promise<number> {
    if (!(await ledger.isAvailable(input.saleId, requested, input.registrationId, isChange))) {
      throw new SalePaddleTakenError();
    }
    return requested;
  }

  /** The lowest number the registration has never held and no one else holds or has held. */
  private async chooseNew(
    ledger: ISalePaddleLedger,
    input: SalePaddleAllocationInput,
  ): Promise<number> {
    const lowest = await ledger.lowestAvailable(
      input.saleId,
      PADDLE_NUMBER_MIN,
      PADDLE_NUMBER_MAX,
      input.registrationId,
      true,
    );
    if (lowest == null) throw new SalePaddleExhaustedError();
    return lowest;
  }

  private async choose(
    ledger: ISalePaddleLedger,
    input: SalePaddleAllocationInput,
    preferred: number | null,
  ): Promise<number> {
    if (
      preferred != null &&
      preferred >= PADDLE_NUMBER_MIN &&
      preferred <= PADDLE_NUMBER_MAX &&
      (await ledger.isAvailable(input.saleId, preferred, input.registrationId))
    ) {
      return preferred;
    }
    const lowest = await ledger.lowestAvailable(
      input.saleId,
      PADDLE_NUMBER_MIN,
      PADDLE_NUMBER_MAX,
      input.registrationId,
    );
    if (lowest == null) throw new SalePaddleExhaustedError();
    return lowest;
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
