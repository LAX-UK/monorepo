import type { LegalEntity } from "@auction/accounting-domain";
import type { Redis } from "ioredis";

/** What a connect request promised, kept server side until Zoho sends the person back. */
export interface ZohoConnectIntent {
  readonly userId: string;
  /** The staff sign-in session that asked: the callback must come from the same one. */
  readonly sessionId: string;
  /** The PKCE verifier; Zoho is given only its S256 challenge. Never sent to the browser. */
  readonly codeVerifier: string;
  readonly organizationId: string;
  readonly entity: LegalEntity;
}

/** Single-use, short-lived `state` values that stand for a connect request. */
export interface ZohoOAuthStateStore {
  put(state: string, intent: ZohoConnectIntent, ttlSeconds: number): Promise<void>;
  /** Reads and removes in one step: a state can be taken once, by one caller. */
  take(state: string): Promise<ZohoConnectIntent | null>;
}

const key = (state: string) => `zoho_books:oauth_state:${state}`;

export class RedisZohoOAuthStateStore implements ZohoOAuthStateStore {
  constructor(private readonly redis: Pick<Redis, "set" | "multi">) {}

  async put(state: string, intent: ZohoConnectIntent, ttlSeconds: number): Promise<void> {
    await this.redis.set(key(state), JSON.stringify(intent), "EX", ttlSeconds);
  }

  async take(state: string): Promise<ZohoConnectIntent | null> {
    // GET and DEL in one transaction: of two callers presenting the same state, only one reads it.
    const results = await this.redis.multi().get(key(state)).del(key(state)).exec();
    const raw = results?.[0]?.[1];
    if (typeof raw !== "string") return null;
    try {
      const value = JSON.parse(raw) as Partial<ZohoConnectIntent>;
      if (
        typeof value.userId === "string" &&
        typeof value.sessionId === "string" &&
        typeof value.codeVerifier === "string" &&
        typeof value.organizationId === "string" &&
        (value.entity === "london_auction_xchange" || value.entity === "london_art_exchange")
      ) {
        return {
          userId: value.userId,
          sessionId: value.sessionId,
          codeVerifier: value.codeVerifier,
          organizationId: value.organizationId,
          entity: value.entity,
        };
      }
    } catch {
      // An unreadable value is as good as none.
    }
    return null;
  }
}
