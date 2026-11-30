import { createInMemorySlidingWindowRateLimiter } from "@/lib/rate-limit/in-memory-rate-limiter";

/** One buyer reads their row a few times a minute at most (a page load, a revisit). */
export const forYouLimiter = createInMemorySlidingWindowRateLimiter({
  windowMs: 60_000,
  maxPerWindow: 30,
});
