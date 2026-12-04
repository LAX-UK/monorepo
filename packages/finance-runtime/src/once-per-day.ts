const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Lets a key through once a day in this process. Keeps a job that retries every few minutes from
 * repeating the same alert line; the keys are bounded by the work that keeps failing.
 */
export class OncePerDay {
  private readonly lastSeen = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  firstToday(key: string): boolean {
    const at = this.now();
    const previous = this.lastSeen.get(key);
    if (previous !== undefined && at - previous < DAY_MS) return false;
    this.lastSeen.set(key, at);
    return true;
  }
}
