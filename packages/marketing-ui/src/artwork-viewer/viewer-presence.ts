/**
 * Whether the viewer has been asked for, and whether it is on the page. A page renders the lazy
 * viewer from the start, but its chunk is only fetched once someone shows intent (`armed`), and
 * `open` waits until the viewer has actually mounted, so the opening transition has a target.
 *
 * A module-level store read with `useSyncExternalStore`. It imports nothing, so it can sit in a
 * page's own code and in the viewer's chunk alike.
 */

const listeners = new Set<() => void>();
let armed = false;
let mounted = 0;

function notify(): void {
  for (const listener of listeners) listener();
}

export function subscribeViewer(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isViewerArmed(): boolean {
  return armed;
}

/** Marks the viewer as asked for, which lets the lazy wrapper start loading it. */
export function armViewer(): void {
  if (armed) return;
  armed = true;
  notify();
}

/** The viewer calls this when it mounts, and the function it returns when it unmounts. */
export function reportViewerMounted(): () => void {
  mounted += 1;
  notify();
  return () => {
    mounted -= 1;
  };
}

/** Resolves once a viewer is on the page, or after `timeoutMs` so a page without one never hangs. */
export function whenViewerMounted(timeoutMs = 3000): Promise<void> {
  if (mounted > 0) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      unsubscribe();
      resolve();
    };
    const unsubscribe = subscribeViewer(() => {
      if (mounted > 0) finish();
    });
    const timer = setTimeout(finish, timeoutMs);
  });
}
