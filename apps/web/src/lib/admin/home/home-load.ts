import { AdminSessionExpiredError } from "@/lib/data/http/admin-session-expired";

/**
 * What a block's loader returns. Every block loads and fails on its own (H24), so a loader never
 * throws: it says whether it has the data, could not get it, or was refused.
 */
export type HomeLoad<T> =
  | { status: "ready"; data: T }
  /** The API was unreachable, slow or answered with something unreadable: the block offers Try again. */
  | { status: "unavailable" }
  /** The API refused this person: the block is absent, not an error. */
  | { status: "forbidden" };

export const homeReady = <T>(data: T): HomeLoad<T> => ({ status: "ready", data });
export const HOME_UNAVAILABLE: HomeLoad<never> = { status: "unavailable" };
export const HOME_FORBIDDEN: HomeLoad<never> = { status: "forbidden" };

/**
 * Runs a loader so that nothing it throws escapes: a throw is an unavailable block. The one
 * exception is an ended session (401): that is rethrown for `redirectIfSessionExpired` to send the
 * person to sign in, rather than quietly dropping or failing blocks.
 */
export async function settleHomeLoad<T>(load: () => Promise<HomeLoad<T>>): Promise<HomeLoad<T>> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof AdminSessionExpiredError) throw error;
    return HOME_UNAVAILABLE;
  }
}

/** Runs a loader at most once per request, so blocks that share a source share one fetch. */
export function onceHomeLoad<T>(load: () => Promise<HomeLoad<T>>): () => Promise<HomeLoad<T>> {
  let pending: Promise<HomeLoad<T>> | undefined;
  return () => {
    pending ??= settleHomeLoad(load);
    return pending;
  };
}
