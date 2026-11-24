import { isEnvelopeSealed, isOpaqueTokenFingerprint } from "./at-rest/constants.js";
import { hashOpaqueToken } from "./at-rest/token-fingerprint.js";
import type { EnvelopeCrypto } from "./crypto/envelope.js";

const wrappedSym = Symbol("auction.auth.atRestWrapped");

// biome-ignore lint/suspicious/noExplicitAny: Better Auth adapter methods use heterogeneous per-model args
type AdapterMethod = (...args: any[]) => Promise<any>;

/** Better Auth DB adapter surface we intercept for column encryption. */
type AuthDbAdapter = {
  create: AdapterMethod;
  findOne: AdapterMethod;
  findMany: AdapterMethod;
  update: AdapterMethod;
  updateMany: AdapterMethod;
  delete: AdapterMethod;
  deleteMany: AdapterMethod;
  transaction: (cb: (tx: AuthDbAdapter) => Promise<unknown>) => Promise<unknown>;
  incrementOne?: AdapterMethod;
  consumeOne?: AdapterMethod;
  count?: AdapterMethod;
  [key: string]: unknown;
};

function isAlreadyWrapped(a: AuthDbAdapter): boolean {
  return Object.getOwnPropertyDescriptor(a, wrappedSym)?.value === true;
}

/** The provider tokens, and the address the provider reported: all sealed at rest. */
const ACCOUNT_FIELDS = ["accessToken", "refreshToken", "idToken", "providerEmail"] as const;
const TWO_FACTOR_FIELDS = ["secret", "backupCodes"] as const;
const OAUTH_TOKEN_FIELDS = ["accessToken", "refreshToken"] as const;
/** Columns sealed with the randomised envelope, per model. The database cannot compare them. */
const SEALED_FIELDS: Readonly<Record<string, readonly string[]>> = {
  account: ACCOUNT_FIELDS,
  twoFactor: TWO_FACTOR_FIELDS,
};
/**
 * The most rows a where clause on a sealed column may narrow to before it is compared in memory.
 * Better Auth always pairs such a clause with the row id, so more than this means a caller bug.
 */
const SEALED_WHERE_CANDIDATE_LIMIT = 100;

type WhereClause = {
  field: string;
  value: unknown;
  operator?: string;
  connector?: string;
  mode?: string;
} & Record<string, unknown>;

function isSealed(value: unknown): value is string {
  return typeof value === "string" && isEnvelopeSealed(value);
}

function encryptFields(
  model: string,
  data: Record<string, unknown>,
  crypto: EnvelopeCrypto,
): Record<string, unknown> {
  const out = { ...data };
  if (model === "account") {
    for (const f of ACCOUNT_FIELDS) {
      const v = out[f];
      if (typeof v === "string" && !isSealed(v)) {
        out[f] = crypto.seal(v);
      }
    }
  } else if (model === "twoFactor") {
    for (const f of TWO_FACTOR_FIELDS) {
      const v = out[f];
      if (typeof v === "string" && !isSealed(v)) {
        out[f] = crypto.seal(v);
      }
    }
  } else if (model === "oauthAccessToken") {
    for (const field of OAUTH_TOKEN_FIELDS) {
      const value = out[field];
      if (typeof value === "string" && !isOpaqueTokenFingerprint(value)) {
        out[field] = hashOpaqueToken(value);
      }
    }
  }
  return out;
}

function hashOauthTokenWhere(model: string, where: unknown): unknown {
  if (model !== "oauthAccessToken") return where;
  if (Array.isArray(where)) return where.map((entry) => hashOauthTokenWhere(model, entry));
  if (!where || typeof where !== "object") return where;
  const clause = where as Record<string, unknown>;
  const field = clause.field;
  const value = clause.value;
  if (
    (field === "accessToken" || field === "refreshToken") &&
    typeof value === "string" &&
    !isOpaqueTokenFingerprint(value)
  ) {
    return { ...clause, value: hashOpaqueToken(value) };
  }
  return clause;
}

function decryptFields(
  model: string,
  data: Record<string, unknown> | null | undefined,
  crypto: EnvelopeCrypto,
): Record<string, unknown> | null | undefined {
  if (!data) return data;
  const out = { ...data };
  if (model === "account") {
    for (const f of ACCOUNT_FIELDS) {
      const v = out[f];
      if (isSealed(v)) {
        try {
          out[f] = crypto.open(v);
        } catch (err) {
          // Ciphertext is corrupt or the DEK rotated without a re-encryption pass.
          // Leave the sealed value in place so the row is still readable downstream,
          // but surface the error so it shows up in logs/Sentry rather than silently
          // returning garbage to the caller.
          console.error("[auth:adapter-at-rest] decryption failed", {
            model,
            field: f,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
  } else if (model === "twoFactor") {
    for (const f of TWO_FACTOR_FIELDS) {
      const v = out[f];
      if (isSealed(v)) {
        try {
          out[f] = crypto.open(v);
        } catch (err) {
          console.error("[auth:adapter-at-rest] decryption failed", {
            model,
            field: f,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }
  }
  return out;
}

/** A stored value read back as plaintext, or null when it cannot be opened. */
function openStored(value: unknown, crypto: EnvelopeCrypto): unknown {
  if (!isSealed(value)) return value;
  try {
    return crypto.open(value);
  } catch {
    return null;
  }
}

function isEmptyIncrement(increment: Record<string, unknown> | undefined): boolean {
  return !increment || Object.keys(increment).length === 0;
}

/** The where clause rewritten for the stored form, or `null` when no row can match it. */
type ResolvedWhere = { where: unknown; sealed: boolean } | null;

/**
 * Rewrites a where clause so that comparisons against sealed columns work on the stored form.
 *
 * Sealing is randomised, so the database cannot compare a sealed column with a plaintext value.
 * Better Auth does exactly that in its compare-and-swap writes (for example, a backup code is used
 * up with `incrementOne` where `id` and the current `backupCodes` both match). For each such clause
 * this reads the candidate rows through the inner adapter, opens the sealed column in memory, and
 * keeps the rows whose plaintext equals the requested value. The clause is then replaced with the
 * ids of those rows and the exact ciphertext that was read, so the database still performs the
 * compare: a concurrent writer re-seals the column, the ciphertext no longer matches, and the write
 * affects no row. Nothing is weakened at rest; plaintext never reaches the database.
 */
async function resolveSealedWhere(
  adapter: AuthDbAdapter,
  model: string,
  where: unknown,
  crypto: EnvelopeCrypto,
): Promise<ResolvedWhere> {
  const hashed = hashOauthTokenWhere(model, where);
  const sealedFields = SEALED_FIELDS[model];
  if (!sealedFields || !Array.isArray(hashed)) return { where: hashed, sealed: false };
  const clauses = hashed as WhereClause[];
  const sealedClauses = clauses.filter(
    (clause) => sealedFields.includes(clause.field) && !isSealed(clause.value),
  );
  if (sealedClauses.length === 0) return { where: hashed, sealed: false };

  for (const clause of sealedClauses) {
    const operator = clause.operator ?? "eq";
    const connector = clause.connector ?? "AND";
    const mode = clause.mode ?? "sensitive";
    if (
      operator !== "eq" ||
      connector !== "AND" ||
      mode !== "sensitive" ||
      typeof clause.value !== "string"
    ) {
      throw new Error(
        `[auth:adapter-at-rest] ${model}.${clause.field} is sealed at rest; only an exact AND match on a string is supported`,
      );
    }
  }
  const rest = clauses.filter((clause) => !sealedClauses.includes(clause));
  if (!rest.some((clause) => (clause.connector ?? "AND") === "AND")) {
    throw new Error(
      `[auth:adapter-at-rest] a where clause on sealed ${model} columns must also narrow by another column`,
    );
  }

  const candidates = (await adapter.findMany({
    model,
    where: rest,
    limit: SEALED_WHERE_CANDIDATE_LIMIT + 1,
  })) as Record<string, unknown>[] | null;
  const rows = Array.isArray(candidates) ? candidates : [];
  if (rows.length > SEALED_WHERE_CANDIDATE_LIMIT) {
    throw new Error(
      `[auth:adapter-at-rest] a where clause on sealed ${model} columns matched too many rows to compare`,
    );
  }
  const matches = rows.filter((row) =>
    sealedClauses.every((clause) => openStored(row[clause.field], crypto) === clause.value),
  );
  if (matches.length === 0) return null;

  return {
    sealed: true,
    where: [
      ...rest,
      { field: "id", operator: "in", value: matches.map((row) => row.id), connector: "AND" },
      ...sealedClauses.map((clause) => ({
        field: clause.field,
        operator: "in",
        value: matches.map((row) => row[clause.field]),
        connector: "AND",
      })),
    ],
  };
}

export function wrapAuthDatabaseAdapter(
  base: AuthDbAdapter,
  crypto: EnvelopeCrypto,
): AuthDbAdapter {
  if (isAlreadyWrapped(base)) {
    return base;
  }

  const wrap = (adapter: AuthDbAdapter): AuthDbAdapter => {
    if (isAlreadyWrapped(adapter)) {
      return adapter;
    }
    const out: AuthDbAdapter = {
      ...adapter,
      async create(
        args: { model: string; data: Record<string, unknown> } & Record<string, unknown>,
      ) {
        const rawOauthTokens =
          args.model === "oauthAccessToken"
            ? {
                accessToken: args.data.accessToken,
                refreshToken: args.data.refreshToken,
              }
            : null;
        const next = {
          ...args,
          data: encryptFields(args.model, args.data, crypto),
        };
        const row = (await adapter.create(next)) as Record<string, unknown> | null;
        const decrypted = decryptFields(args.model, row, crypto);
        return decrypted && rawOauthTokens ? { ...decrypted, ...rawOauthTokens } : decrypted;
      },
      async findOne(args: { model: string } & Record<string, unknown>) {
        const resolved = await resolveSealedWhere(adapter, args.model, args.where, crypto);
        if (!resolved) return null;
        const row = (await adapter.findOne({ ...args, where: resolved.where })) as Record<
          string,
          unknown
        > | null;
        return decryptFields(args.model, row, crypto);
      },
      async findMany(args: { model: string } & Record<string, unknown>) {
        const resolved = await resolveSealedWhere(adapter, args.model, args.where, crypto);
        if (!resolved) return [];
        const rows = (await adapter.findMany({ ...args, where: resolved.where })) as
          | Record<string, unknown>[]
          | null;
        if (!Array.isArray(rows)) return rows;
        return rows.map((r) => decryptFields(args.model, r, crypto) as Record<string, unknown>);
      },
      async update(
        args: {
          model: string;
          where: unknown;
          update: Record<string, unknown>;
        } & Record<string, unknown>,
      ) {
        const resolved = await resolveSealedWhere(adapter, args.model, args.where, crypto);
        if (!resolved) return null;
        const next = {
          ...args,
          where: resolved.where,
          update: encryptFields(args.model, args.update, crypto),
        };
        const row = (await adapter.update(next)) as Record<string, unknown> | null;
        return decryptFields(args.model, row, crypto);
      },
      async updateMany(
        args: {
          model: string;
          where: unknown;
          update: Record<string, unknown>;
        } & Record<string, unknown>,
      ) {
        const resolved = await resolveSealedWhere(adapter, args.model, args.where, crypto);
        if (!resolved) return 0;
        const next = {
          ...args,
          where: resolved.where,
          update: encryptFields(args.model, args.update, crypto),
        };
        return adapter.updateMany(next);
      },
      async delete(args: { model: string; where: unknown } & Record<string, unknown>) {
        const resolved = await resolveSealedWhere(adapter, args.model, args.where, crypto);
        if (!resolved) return;
        return adapter.delete({ ...args, where: resolved.where });
      },
      async deleteMany(args: { model: string; where: unknown } & Record<string, unknown>) {
        const resolved = await resolveSealedWhere(adapter, args.model, args.where, crypto);
        if (!resolved) return 0;
        return adapter.deleteMany({ ...args, where: resolved.where });
      },
      async transaction(cb: (tx: AuthDbAdapter) => Promise<unknown>) {
        return adapter.transaction(async (tx) => cb(wrap(tx as AuthDbAdapter)));
      },
    };
    const { incrementOne, consumeOne, count } = adapter;
    // Better Auth's guarded single-row writes: a backup code is used up, and a failed-attempt
    // counter moves, only when the where clause still matches. Each must see sealed columns.
    if (incrementOne) {
      out.incrementOne = async (
        args: {
          model: string;
          where: unknown;
          set?: Record<string, unknown>;
          increment?: Record<string, unknown>;
        } & Record<string, unknown>,
      ) => {
        const resolved = await resolveSealedWhere(adapter, args.model, args.where, crypto);
        if (!resolved) return null;
        const set = args.set ? encryptFields(args.model, args.set, crypto) : undefined;
        // A swap guarded by a sealed column carries no counter, so it is a plain conditional
        // update. On Postgres the adapter's `incrementOne` keeps the guard only inside a subquery,
        // which a waiting writer does not re-check after the row lock is released: two racing
        // swaps could both succeed. `update` filters on the guard itself, and Postgres re-checks it.
        const row = (
          resolved.sealed && set && isEmptyIncrement(args.increment)
            ? await adapter.update({ model: args.model, where: resolved.where, update: set })
            : await incrementOne.call(adapter, {
                ...args,
                where: resolved.where,
                ...(set ? { set } : {}),
              })
        ) as Record<string, unknown> | null;
        return decryptFields(args.model, row, crypto);
      };
    }
    if (consumeOne) {
      out.consumeOne = async (
        args: { model: string; where: unknown } & Record<string, unknown>,
      ) => {
        const resolved = await resolveSealedWhere(adapter, args.model, args.where, crypto);
        if (!resolved) return null;
        const row = (await consumeOne.call(adapter, { ...args, where: resolved.where })) as Record<
          string,
          unknown
        > | null;
        return decryptFields(args.model, row, crypto);
      };
    }
    if (count) {
      out.count = async (args: { model: string; where?: unknown } & Record<string, unknown>) => {
        const resolved = await resolveSealedWhere(adapter, args.model, args.where, crypto);
        if (!resolved) return 0;
        return count.call(adapter, { ...args, where: resolved.where });
      };
    }
    Object.defineProperty(out, wrappedSym, { value: true, enumerable: false });
    return out;
  };

  return wrap(base);
}
