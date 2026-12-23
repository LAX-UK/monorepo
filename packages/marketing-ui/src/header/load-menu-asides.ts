import { resolveWithin } from "../resolve-within.js";

/** How long the header waits for all its menu data together. */
export const MENU_TILES_TIMEOUT_MS = 1200;

/** Reads one menu's tiles. It may reject; the loader treats that as "no tiles". */
export type MenuTileAdapter<T> = () => Promise<readonly T[]>;

/**
 * What each adapter gave: its tiles, or `null` when it failed, ran past the cap or found nothing.
 * Callers leave a section's `aside` unset for `null`, so that panel stays today's plain list.
 */
export type MenuTiles<A extends Record<string, MenuTileAdapter<unknown>>> = {
  [K in keyof A]: A[K] extends MenuTileAdapter<infer T> ? T[] | null : never;
};

/**
 * Runs every menu's adapter in parallel, each raced against the same cap, so one slow or broken
 * menu never delays or breaks the others. The race leaves a slow read running, so it still fills
 * any cache it writes to and the next page has the tiles.
 */
export async function loadMenuTiles<A extends Record<string, MenuTileAdapter<unknown>>>(
  adapters: A,
  timeoutMs: number = MENU_TILES_TIMEOUT_MS,
): Promise<MenuTiles<A>> {
  const entries = await Promise.all(
    Object.entries(adapters).map(async ([id, adapter]) => {
      const tiles = await resolveWithin<readonly unknown[] | null>(
        Promise.resolve().then(adapter),
        timeoutMs,
        null,
      );
      return [id, tiles && tiles.length > 0 ? [...tiles] : null] as const;
    }),
  );
  return Object.fromEntries(entries) as MenuTiles<A>;
}
