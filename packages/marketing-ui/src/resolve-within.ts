/**
 * Waits at most `ms` for `work`, then settles on `fallback`. A rejection also settles on
 * `fallback`. The wait is a race, not an abort: `work` keeps running after the timeout, so a slow
 * read that succeeds still fills any cache it writes to.
 */
export async function resolveWithin<T>(work: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
