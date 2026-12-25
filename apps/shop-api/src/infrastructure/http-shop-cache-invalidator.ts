import type { ShopCacheInvalidator } from "../application/ports/shop-cache-invalidator.js";

/** The tags lax shop caches the header menus' reads under and lets shop-api purge. */
export const SHOP_CATALOGUE_TAGS: readonly string[] = ["shop:categories", "shop:artists"];

const ATTEMPT_TIMEOUT_MS = 2_000;
const RETRY_DELAY_MS = 500;
const MAX_ATTEMPTS = 2;
const DEBOUNCE_MS = 1_000;

export const SHOP_REVALIDATE_SECRET_HEADER = "x-revalidate-secret";

export type HttpShopCacheInvalidatorConfig = {
  url: string;
  secret: string;
  fetchImpl?: typeof fetch;
  retryDelayMs?: number;
  /** How long a purge waits for more edits to join it; lax shop limits this route to 30 a minute. */
  debounceMs?: number;
};

type Batch = {
  tags: Set<string>;
  due: boolean;
  waiters: { resolve: () => void; reject: (error: unknown) => void }[];
};

/**
 * Sends purges to lax shop without hammering its rate-limited route: at most one request is in
 * flight and at most one more waits behind it. Calls inside the debounce window, or while a
 * request is out, share the waiting request, which carries the union of their tags. Every caller
 * settles with the outcome of the request that covered it.
 */
export function createHttpShopCacheInvalidator(
  config: HttpShopCacheInvalidatorConfig,
): ShopCacheInvalidator {
  const fetchImpl = config.fetchImpl ?? fetch;
  const retryDelayMs = config.retryDelayMs ?? RETRY_DELAY_MS;
  const debounceMs = config.debounceMs ?? DEBOUNCE_MS;
  let inFlight = false;
  let pending: Batch | null = null;

  async function attempt(tags: readonly string[]): Promise<void> {
    const response = await fetchImpl(config.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [SHOP_REVALIDATE_SECRET_HEADER]: config.secret,
      },
      body: JSON.stringify({ tags }),
      signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`lax shop revalidation responded ${response.status}`);
    }
  }

  async function deliver(tags: readonly string[]): Promise<void> {
    let lastError: unknown;
    for (let n = 1; n <= MAX_ATTEMPTS; n++) {
      try {
        await attempt(tags);
        return;
      } catch (error) {
        lastError = error;
        if (n < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, retryDelayMs));
      }
    }
    throw lastError;
  }

  function sendWhenReady(): void {
    if (inFlight || !pending?.due) return;
    const batch = pending;
    pending = null;
    inFlight = true;
    deliver([...batch.tags])
      .then(
        () => {
          for (const waiter of batch.waiters) waiter.resolve();
        },
        (error: unknown) => {
          for (const waiter of batch.waiters) waiter.reject(error);
        },
      )
      .finally(() => {
        inFlight = false;
        sendWhenReady();
      });
  }

  return {
    invalidateCatalogue(tags: readonly string[] = SHOP_CATALOGUE_TAGS) {
      return new Promise<void>((resolve, reject) => {
        let batch = pending;
        if (!batch) {
          const created: Batch = { tags: new Set(), due: false, waiters: [] };
          batch = created;
          pending = created;
          setTimeout(() => {
            created.due = true;
            sendWhenReady();
          }, debounceMs);
        }
        for (const tag of tags) batch.tags.add(tag);
        batch.waiters.push({ resolve, reject });
      });
    },
  };
}

export const noopShopCacheInvalidator: ShopCacheInvalidator = {
  invalidateCatalogue: async () => {},
};
