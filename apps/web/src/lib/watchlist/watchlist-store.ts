/**
 * What the viewer has saved or unsaved this visit, shared by every control that shows a lot's
 * Watch state: the lot card heart, the quick look's Watch and the lot page's own toggle. Each
 * control starts from the watched list its page read (`initialWatching`); once the viewer saves or
 * unsaves a lot anywhere, that answer is the lot's state for every control until the visit ends.
 *
 * A store belongs to one provider (one person, one page load), never to the module: on the server
 * a module-level store would be shared by every request.
 */
export type WatchlistEntry = {
  /** The lot's saved state as the viewer last set it this visit. */
  watching: boolean;
  /** A save or unsave is on its way: every control for the lot waits for it. */
  busy: boolean;
};

export type WatchlistStore = {
  get: (lotId: string) => WatchlistEntry | undefined;
  /** Sets a lot's entry; `undefined` forgets it, so the lot follows its page's read again. */
  set: (lotId: string, entry: WatchlistEntry | undefined) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createWatchlistStore(): WatchlistStore {
  const entries = new Map<string, WatchlistEntry>();
  const listeners = new Set<() => void>();
  return {
    get: (lotId) => entries.get(lotId),
    set: (lotId, entry) => {
      if (entry) entries.set(lotId, entry);
      else entries.delete(lotId);
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
