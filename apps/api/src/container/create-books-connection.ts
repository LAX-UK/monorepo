import {
  type LogLevel,
  ZohoBooksTokenSealer,
  type ZohoLogger,
  createFetchTransport,
  parseZohoBooksConfig,
  systemClock,
} from "@auction/accounting-zoho-books";
import type { Database } from "@auction/db";
import {
  DrizzleZohoConnectionRegistry,
  RedisZohoOAuthStateStore,
  ZohoBooksConnectService,
  type ZohoConnectionRegistry,
} from "@auction/finance-runtime";
import type { Redis } from "ioredis";
import type { Env } from "../env.js";
import type { AppLogger } from "../lib/logger.js";

export type ContainerBooksConnection = {
  /** `null` until every Books sign-in setting is present. */
  connect: ZohoBooksConnectService | null;
  registry: ZohoConnectionRegistry;
};

type BooksConnectionEnv = Pick<
  Env,
  | "APP_ENV"
  | "ZOHO_BOOKS_CLIENT_ID"
  | "ZOHO_BOOKS_CLIENT_SECRET"
  | "ZOHO_BOOKS_TOKEN_DEK_KEY"
  | "ZOHO_BOOKS_REDIRECT_URI"
  | "ZOHO_BOOKS_API_BASE_URL"
  | "ZOHO_BOOKS_ACCOUNTS_BASE_URL"
>;

/** Routes the connect flow's events (fixed codes and ids, never a token) into the API's logger. */
function zohoLogger(logger: Pick<AppLogger, "info" | "warn" | "error">): ZohoLogger {
  return {
    log(level: LogLevel, event: string, fields: Readonly<Record<string, unknown>>) {
      const write = level === "debug" ? "info" : level;
      logger[write]({ ...fields, event }, event);
    },
  };
}

/**
 * Finance › Accounting's Books connection. The connect flow exists only when the client id and
 * secret, the token key and the redirect URI are all set; a bad Zoho host or token key stops
 * start-up rather than leaving a flow that could send a token somewhere else.
 */
export function createBooksConnection(input: {
  db: Database;
  redis: Redis;
  env: BooksConnectionEnv;
  logger: Pick<AppLogger, "info" | "warn" | "error">;
}): ContainerBooksConnection {
  const { env } = input;
  const registry = new DrizzleZohoConnectionRegistry(input.db);
  const redirectUri = env.ZOHO_BOOKS_REDIRECT_URI;
  if (
    !env.ZOHO_BOOKS_CLIENT_ID ||
    !env.ZOHO_BOOKS_CLIENT_SECRET ||
    !env.ZOHO_BOOKS_TOKEN_DEK_KEY ||
    !redirectUri
  ) {
    return { connect: null, registry };
  }
  const config = parseZohoBooksConfig({
    ZOHO_BOOKS_CLIENT_ID: env.ZOHO_BOOKS_CLIENT_ID,
    ZOHO_BOOKS_CLIENT_SECRET: env.ZOHO_BOOKS_CLIENT_SECRET,
    ZOHO_BOOKS_TOKEN_DEK_KEY: env.ZOHO_BOOKS_TOKEN_DEK_KEY,
    ...(env.ZOHO_BOOKS_API_BASE_URL
      ? { ZOHO_BOOKS_API_BASE_URL: env.ZOHO_BOOKS_API_BASE_URL }
      : {}),
    ...(env.ZOHO_BOOKS_ACCOUNTS_BASE_URL
      ? { ZOHO_BOOKS_ACCOUNTS_BASE_URL: env.ZOHO_BOOKS_ACCOUNTS_BASE_URL }
      : {}),
  });
  return {
    registry,
    connect: new ZohoBooksConnectService({
      config,
      redirectUri,
      appEnv: env.APP_ENV,
      sealer: ZohoBooksTokenSealer.fromKey(config.tokenDekKey),
      transport: createFetchTransport({ maxResponseBytes: config.maxResponseBytes }),
      clock: systemClock,
      states: new RedisZohoOAuthStateStore(input.redis),
      registry,
      logger: zohoLogger(input.logger),
    }),
  };
}
