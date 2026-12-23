export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSec?: number;
};

export interface IRateLimitStore {
  increment(key: string, limit: number, windowSec: number): Promise<RateLimitResult>;
  /** Forgets a key's count, so an allowance taken for work that never started can be used again. */
  reset?(key: string): Promise<void>;
  /**
   * Gives back one use of the key's allowance, so a count taken for work that did not happen does
   * not stand. Never below zero, and the window is left as it is; unlike `reset`, the other uses
   * counted on the key stay counted.
   */
  decrement?(key: string): Promise<void>;
}
