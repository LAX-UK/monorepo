import type { ICacheProvider } from "../interfaces/cache.js";
import type { IClosingSoonSentLedger } from "./closing-soon-email.planner.js";

/** Long enough to outlast the lot's close and any extension; the outbox key is the durable guard. */
const SENT_TTL_SECONDS = 3 * 86_400;

/** Remembers emailed lots in the cache, so a lot inside a list is never emailed again alone. */
export class CacheClosingSoonSentLedger implements IClosingSoonSentLedger {
  constructor(private readonly cache: ICacheProvider) {}

  async has(key: string): Promise<boolean> {
    return (await this.cache.get(`closingSoonSent:${key}`)) !== null;
  }

  async mark(keys: readonly string[]): Promise<void> {
    for (const key of keys) await this.cache.set(`closingSoonSent:${key}`, "1", SENT_TTL_SECONDS);
  }
}
