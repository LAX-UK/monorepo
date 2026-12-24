import type { ShopCacheInvalidator } from "../application/ports/shop-cache-invalidator.js";

/** The tags lax shop caches the header menus' reads under and lets shop-api purge. */
export const SHOP_CATALOGUE_TAGS: readonly string[] = ["shop:categories", "shop:artists"];

const ATTEMPT_TIMEOUT_MS = 2_000;
const RETRY_DELAY_MS = 500;
const MAX_ATTEMPTS = 2;

export const SHOP_REVALIDATE_SECRET_HEADER = "x-revalidate-secret";

export type HttpShopCacheInvalidatorConfig = {
  url: string;
  secret: string;
  fetchImpl?: typeof fetch;
  retryDelayMs?: number;
};

export function createHttpShopCacheInvalidator(
  config: HttpShopCacheInvalidatorConfig,
): ShopCacheInvalidator {
  const fetchImpl = config.fetchImpl ?? fetch;
  const retryDelayMs = config.retryDelayMs ?? RETRY_DELAY_MS;

  async function attempt(): Promise<void> {
    const response = await fetchImpl(config.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [SHOP_REVALIDATE_SECRET_HEADER]: config.secret,
      },
      body: JSON.stringify({ tags: SHOP_CATALOGUE_TAGS }),
      signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`lax shop revalidation responded ${response.status}`);
    }
  }

  return {
    async invalidateCatalogue() {
      let lastError: unknown;
      for (let n = 1; n <= MAX_ATTEMPTS; n++) {
        try {
          await attempt();
          return;
        } catch (error) {
          lastError = error;
          if (n < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, retryDelayMs));
        }
      }
      throw lastError;
    },
  };
}

export const noopShopCacheInvalidator: ShopCacheInvalidator = {
  invalidateCatalogue: async () => {},
};
