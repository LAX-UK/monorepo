export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSec?: number;
};

export interface IRateLimitStore {
  increment(key: string, limit: number, windowSec: number): Promise<RateLimitResult>;
  /** Forgets a key's count, so an allowance taken for work that never started can be used again. */
  reset?(key: string): Promise<void>;
}
