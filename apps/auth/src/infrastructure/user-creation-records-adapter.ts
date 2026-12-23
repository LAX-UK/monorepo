import {
  type IdentityEventPublisher,
  signUpLegalAcceptance,
  signUpViaLaxAuctions,
} from "@auction/auth";
import type { IdentityDatabase } from "@auction/identity-db";
import { subjectLegalAcceptance } from "@auction/identity-db/schema";
import { getCurrentAuthContext } from "@better-auth/core/context";
import { getOAuthState } from "better-auth/api";
import { legalAcceptanceRows } from "./drizzle-legal-acceptance.recorder.js";

// biome-ignore lint/suspicious/noExplicitAny: Better Auth adapter methods use heterogeneous per-model args
type AdapterMethod = (...args: any[]) => Promise<any>;

type AuthDbAdapter = {
  create: AdapterMethod;
  transaction: (cb: (tx: AuthDbAdapter) => Promise<unknown>) => Promise<unknown>;
  [key: string]: unknown;
};

/** Builds the Better Auth adapter over a Drizzle executor (the database, or one transaction). */
export type AdapterOnExecutor = (executor: IdentityDatabase) => AuthDbAdapter;

type SignUpRequest = {
  context: Awaited<ReturnType<typeof getCurrentAuthContext>> | null;
  oauthState: unknown;
};

/**
 * One thing stored with every new user row: it says when the request calls for it and writes it on
 * the transaction that holds the row. Adding another is adding an entry to the list, not another
 * branch in the adapter.
 */
type NewUserRecord = {
  isDue(request: SignUpRequest): boolean;
  write(
    executor: IdentityDatabase,
    subjectId: string,
    created: Record<string, unknown>,
    request: SignUpRequest,
  ): Promise<void>;
};

/** The record of the Terms and Privacy notice the person was shown. */
function legalAcceptanceRecord(now: () => Date): NewUserRecord {
  return {
    isDue: ({ context, oauthState }) => signUpLegalAcceptance("", context, oauthState) !== null,
    async write(executor, subjectId, _created, { context, oauthState }) {
      const due = signUpLegalAcceptance(subjectId, context, oauthState);
      if (!due) return;
      await executor
        .insert(subjectLegalAcceptance)
        .values(legalAcceptanceRows(due, now()))
        .onConflictDoNothing();
    },
  };
}

/**
 * The account's own creation time, which is the time the "joined" event reports. It is read from
 * the row the insert returned and never made up: a row without one fails the transaction.
 */
function accountCreatedAt(created: Record<string, unknown>): Date {
  const value = created.createdAt;
  const parsed =
    value instanceof Date ? value : typeof value === "string" ? new Date(value) : undefined;
  if (!parsed || Number.isNaN(parsed.getTime())) throw new Error("user_created_at_missing");
  return parsed;
}

/** The "joined via lax auctions" event, for an account created from the lax auctions pages. */
function laxAuctionsJoinedRecord(events: IdentityEventPublisher): NewUserRecord {
  return {
    isDue: ({ context, oauthState }) => signUpViaLaxAuctions(context, oauthState),
    async write(executor, subjectId, created) {
      await events.publish(
        {
          type: "user.lax_auctions_joined",
          userId: subjectId,
          joinedAt: accountCreatedAt(created),
        },
        { transaction: executor },
      );
    },
  };
}

const wrappedSym = Symbol("auction.auth.userCreationRecordsWrapped");

/**
 * Stores a new user row together with the records that belong to it in one database transaction:
 * all commit, or none does. Better Auth runs `user.create.after` hooks only once the insert has
 * committed, so a record written there could fail on its own and leave an account without it.
 * The records are the Terms and Privacy notice the person was shown and, for a sign-up from the
 * lax auctions pages, the "joined via lax auctions" event. Each commits atomically with the user
 * row, by design.
 *
 * Every way an account is created (email sign-up, Google or Apple sign-in) goes through Better
 * Auth's `user` insert, so this one place covers them all. Magic link sign-in has sign-up disabled
 * and passkey registration only adds a credential to an existing user, so neither creates a row.
 * Records are written only here, so they can only ever belong to a new account: a social sign-in
 * that links to an existing account inserts into `account`, not `user`, and writes none. A sign-up
 * that calls for no record is stored as before; a record that is due and cannot be written rolls
 * the user row back, and the sign-up fails.
 */
export function wrapUserCreationRecordsAdapter(
  base: AuthDbAdapter,
  deps: {
    db: IdentityDatabase;
    adapterOn: AdapterOnExecutor;
    now?: () => Date;
    /** Where the joined event is stored; without it no event is written. */
    events?: IdentityEventPublisher;
  },
): AuthDbAdapter {
  const records: NewUserRecord[] = [
    legalAcceptanceRecord(deps.now ?? (() => new Date())),
    ...(deps.events ? [laxAuctionsJoinedRecord(deps.events)] : []),
  ];
  // Assumption: `drizzleAdapter` runs without `transaction: true`, so Better Auth's
  // `runWithTransaction` uses the plain adapter and this wrapper opens the only transaction around
  // the user insert. If that option is ever enabled, join the active transaction instead of opening
  // a second one on another pooled connection.
  const wrap = (adapter: AuthDbAdapter): AuthDbAdapter => {
    if (Object.getOwnPropertyDescriptor(adapter, wrappedSym)?.value === true) return adapter;
    const out: AuthDbAdapter = {
      ...adapter,
      async create(args: { model: string; data: { id?: string } } & Record<string, unknown>) {
        if (args.model !== "user") return adapter.create(args);
        const request: SignUpRequest = {
          context: await getCurrentAuthContext().catch(() => null),
          oauthState: await getOAuthState().catch(() => null),
        };
        // Decided before the insert; the subject is filled in from the row the insert returns.
        const due = records.filter((record) => record.isDue(request));
        if (due.length === 0) return adapter.create(args);
        return deps.db.transaction(async (tx) => {
          const executor = tx as unknown as IdentityDatabase;
          const created = await deps.adapterOn(executor).create(args);
          if (!created?.id) throw new Error("user_not_stored");
          for (const record of due)
            await record.write(executor, created.id as string, created, request);
          return created;
        });
      },
      async transaction(cb: (tx: AuthDbAdapter) => Promise<unknown>) {
        return adapter.transaction(async (tx) => cb(wrap(tx as AuthDbAdapter)));
      },
    };
    Object.defineProperty(out, wrappedSym, { value: true, enumerable: false });
    return out;
  };
  return wrap(base);
}
