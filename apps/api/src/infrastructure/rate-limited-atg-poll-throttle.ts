import {
  ATG_POLL_COOLDOWN_SEC,
  type AtgPollThrottle,
} from "../services/admin/atg-admin.service.js";
import type { IRateLimitStore } from "../services/interfaces/rate-limit-store.js";

/** One check of ATG per sale per cooldown, counted in the shared rate-limit store. */
export class RateLimitedAtgPollThrottle implements AtgPollThrottle {
  constructor(private readonly store: IRateLimitStore) {}

  async tryAcquire(saleId: string): Promise<boolean> {
    const result = await this.store.increment(this.key(saleId), 1, ATG_POLL_COOLDOWN_SEC);
    return result.allowed;
  }

  async release(saleId: string): Promise<void> {
    await this.store.reset?.(this.key(saleId));
  }

  private key(saleId: string): string {
    return `rl:atg-poll:${saleId}`;
  }
}
