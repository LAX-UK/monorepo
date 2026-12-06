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

/** The account's own creation time, which is the time the "joined" event reports. */
function createdAtOf(created: { createdAt?: unknown }): Date {
  return created.createdAt instanceof Date ? created.createdAt : new Date();
}

const wrappedSym = Symbol("auction.auth.userLegalAcceptanceWrapped");

/**
 * Stores a new user row and the record of the Terms and Privacy notice its owner was shown in one
 * database transaction: both commit, or neither does. Better Auth runs `user.create.after` hooks
 * only once the insert has committed, so a record written there could fail on its own and leave an
 * account that has no record.
 *
 * Every way an account is created (email sign-up, Google or Apple sign-in) goes through Better
 * Auth's `user` insert, so this one place covers them all. Magic link sign-in has sign-up disabled
 * and passkey registration only adds a credential to an existing user, so neither creates a row. A sign-up
 * that carries no statement from the hosted pages claims none and is stored as before; a record that
 * is due and cannot be written rolls the user row back, and the sign-up fails.
 *
 * A sign-up that came from the LAX Auctions pages also stores the "joined via LAX Auctions" event in
 * this transaction. It is written only here, so it can only ever mark a new account, and it fails
 * only when the user row would fail too. A sign-up without that marker is stored exactly as before.
 */
export function wrapUserLegalAcceptanceAdapter(
  base: AuthDbAdapter,
  deps: {
    db: IdentityDatabase;
    adapterOn: AdapterOnExecutor;
    now?: () => Date;
    /** Where the joined event is stored; without it no event is written. */
    events?: IdentityEventPublisher;
  },
): AuthDbAdapter {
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
        const context = await getCurrentAuthContext().catch(() => null);
        const oauthState = await getOAuthState().catch(() => null);
        // Decided before the insert; the subject is filled in from the row the insert returns.
        const due = signUpLegalAcceptance("", context, oauthState);
        const joined = deps.events !== undefined && signUpViaLaxAuctions(context, oauthState);
        if (!due && !joined) return adapter.create(args);
        return deps.db.transaction(async (tx) => {
          const executor = tx as unknown as IdentityDatabase;
          const created = await deps.adapterOn(executor).create(args);
          if (!created?.id) throw new Error("user_not_stored");
          const subjectId = created.id as string;
          if (due) {
            await executor
              .insert(subjectLegalAcceptance)
              .values(
                legalAcceptanceRows({ ...due, subjectId }, (deps.now ?? (() => new Date()))()),
              )
              .onConflictDoNothing();
          }
          if (joined) {
            await deps.events?.publish(
              {
                type: "user.lax_auctions_joined",
                userId: subjectId,
                joinedAt: createdAtOf(created),
              },
              { transaction: executor },
            );
          }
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
