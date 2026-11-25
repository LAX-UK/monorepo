import { readFileSync } from "node:fs";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import * as schema from "../../schema/index.js";
import { fakeSeedDatabase } from "../../testing/fake-seed-database.js";
import { resetSeededAccountPasswords } from "../runners/reset-seeded-passwords-cli.js";
import { resetSeededPasswords } from "./reset-seeded-passwords.js";
import { LOCAL_SEED_PASSWORD } from "./seed-target-guard.js";
import { seededAccountEmails } from "./seeded-account-emails.js";

const REMOTE_URL = "postgresql://u:p@db-test-lon1.example.com:25060/defaultdb";
const LOCAL_URL = "postgresql://u:p@localhost:5432/auction_ci";
const STRONG = "s".repeat(24);
const NEW_PASSWORD = "n".repeat(24);
const dialect = new PgDialect();

type Op = {
  kind: "update" | "delete";
  table: unknown;
  values?: Record<string, unknown>;
  params: unknown[];
};

/** A recording stand-in for the transaction: rows per table are scripted, writes are recorded. */
function fakeTransaction(rows: Map<unknown, unknown[]>) {
  const ops: Op[] = [];
  const selects: { table: unknown; params: unknown[] }[] = [];
  const paramsOf = (where: unknown) => dialect.sqlToQuery(where as never).params;
  const tx = {
    select: () => ({
      from: (table: unknown) => ({
        where: async (where: unknown) => {
          selects.push({ table, params: paramsOf(where) });
          return rows.get(table) ?? [];
        },
      }),
    }),
    update: (table: unknown) => ({
      set: (values: Record<string, unknown>) => ({
        where: async (where: unknown) => {
          ops.push({ kind: "update", table, values, params: paramsOf(where) });
        },
      }),
    }),
    delete: (table: unknown) => ({
      where: (where: unknown) => ({
        returning: async () => {
          ops.push({ kind: "delete", table, params: paramsOf(where) });
          return rows.get(`deleted:${String(table === schema.session)}`) ?? [];
        },
      }),
    }),
  };
  const db = { transaction: async <T>(run: (t: typeof tx) => Promise<T>) => run(tx) };
  return { db: db as never, ops, selects };
}

const SEEDED = seededAccountEmails();

function scripted(options: {
  users: number;
  credentials: number;
  sessions: number;
  tokens: number;
}) {
  const ids = Array.from({ length: options.users }, (_, n) => ({ id: `user-${n}` }));
  return new Map<unknown, unknown[]>([
    [schema.user, ids],
    [schema.account, ids.slice(0, options.credentials).map((row) => ({ userId: row.id }))],
    [schema.session, [{ total: options.sessions }]],
    [schema.oauthAccessToken, [{ total: options.tokens }]],
    ["deleted:true", Array.from({ length: options.sessions }, (_, n) => ({ id: `s${n}` }))],
    ["deleted:false", Array.from({ length: options.tokens }, (_, n) => ({ id: `t${n}` }))],
  ]);
}

describe("seededAccountEmails", () => {
  it("lists the legacy demo, demo-full and check accounts once each, lower case", () => {
    expect(SEEDED).toContain("admin@lax.bid");
    expect(SEEDED).toContain("collector@lax.bid");
    expect(SEEDED).toContain("check-admin@lax.bid");
    expect(SEEDED).toContain("staff-compliance@lax.bid");
    expect(new Set(SEEDED).size).toBe(SEEDED.length);
    expect(SEEDED.every((email) => email === email.toLowerCase())).toBe(true);
  });
});

describe("resetSeededPasswords", () => {
  it("looks up only the emails it is given", async () => {
    const fake = fakeTransaction(scripted({ users: 2, credentials: 2, sessions: 1, tokens: 1 }));
    await resetSeededPasswords(fake.db, {
      emails: ["Admin@lax.bid", "user1@lax.bid"],
      password: NEW_PASSWORD,
      dryRun: false,
    });
    expect(fake.selects[0]?.params).toEqual(["admin@lax.bid", "user1@lax.bid"]);
  });

  it("sets the password hash on the credential accounts of the found users only", async () => {
    const fake = fakeTransaction(scripted({ users: 2, credentials: 2, sessions: 0, tokens: 0 }));
    const counts = await resetSeededPasswords(fake.db, {
      emails: ["a@lax.bid", "b@lax.bid", "missing@lax.bid"],
      password: NEW_PASSWORD,
      dryRun: false,
    });
    const update = fake.ops.find((op) => op.kind === "update" && op.table === schema.account);
    expect(update?.params).toEqual(expect.arrayContaining(["user-0", "user-1", "credential"]));
    expect(update?.values?.password).toEqual(expect.any(String));
    expect(update?.values?.password).not.toBe(NEW_PASSWORD);
    expect(counts).toMatchObject({
      found: 2,
      notFound: 1,
      passwordsUpdated: 2,
      withoutPassword: 0,
    });
  });

  it("ends identity sessions, relying-party tokens and Shop sessions", async () => {
    const fake = fakeTransaction(scripted({ users: 2, credentials: 2, sessions: 3, tokens: 2 }));
    const counts = await resetSeededPasswords(fake.db, {
      emails: ["a@lax.bid", "b@lax.bid"],
      password: NEW_PASSWORD,
      dryRun: false,
    });
    const touched = fake.ops.map(
      (op) =>
        `${op.kind}:${op.table === schema.session ? "session" : op.table === schema.oauthAccessToken ? "token" : op.table === schema.shopIdentitySession ? "shop" : "account"}`,
    );
    expect(touched).toEqual(
      expect.arrayContaining(["delete:session", "delete:token", "update:shop"]),
    );
    expect(counts).toMatchObject({ sessionsEnded: 3, tokensEnded: 2 });
  });

  it("writes nothing on a dry run and reports what it would do", async () => {
    const fake = fakeTransaction(scripted({ users: 3, credentials: 2, sessions: 4, tokens: 1 }));
    const counts = await resetSeededPasswords(fake.db, {
      emails: ["a@lax.bid", "b@lax.bid", "c@lax.bid", "d@lax.bid"],
      password: NEW_PASSWORD,
      dryRun: true,
    });
    expect(fake.ops).toEqual([]);
    expect(counts).toEqual({
      found: 3,
      notFound: 1,
      withoutPassword: 1,
      passwordsUpdated: 2,
      sessionsEnded: 4,
      tokensEnded: 1,
    });
  });

  it("does nothing when no seeded account exists", async () => {
    const fake = fakeTransaction(scripted({ users: 0, credentials: 0, sessions: 0, tokens: 0 }));
    const counts = await resetSeededPasswords(fake.db, {
      emails: ["a@lax.bid"],
      password: NEW_PASSWORD,
      dryRun: false,
    });
    expect(fake.ops).toEqual([]);
    expect(counts.notFound).toBe(1);
  });

  it("never returns the password", async () => {
    const fake = fakeTransaction(scripted({ users: 1, credentials: 1, sessions: 1, tokens: 1 }));
    const counts = await resetSeededPasswords(fake.db, {
      emails: ["a@lax.bid"],
      password: NEW_PASSWORD,
      dryRun: false,
    });
    expect(JSON.stringify(counts)).not.toContain(NEW_PASSWORD);
  });
});

describe("reset-seeded-passwords CLI guard", () => {
  const marked = (environment: string) =>
    fakeSeedDatabase({ name: "defaultdb", mark: { environment, database_name: "defaultdb" } });
  type Tx = Parameters<typeof resetSeededAccountPasswords>[0];
  const asDb = (db: unknown) => db as Tx;

  it("writes nothing on an unmarked database", async () => {
    const fake = fakeSeedDatabase({ name: "defaultdb" });
    const reset = vi.fn(async () => ({}) as never);
    await expect(
      resetSeededAccountPasswords(
        asDb(fake.db),
        { databaseUrl: REMOTE_URL, seedAccountPassword: STRONG },
        false,
        reset,
      ),
    ).rejects.toThrow(/not marked/);
    expect(reset).not.toHaveBeenCalled();
    expect(fake.wrote()).toBe(false);
  });

  it("writes nothing on production", async () => {
    const fake = marked("test");
    const reset = vi.fn(async () => ({}) as never);
    await expect(
      resetSeededAccountPasswords(
        asDb(fake.db),
        { databaseUrl: REMOTE_URL, appEnv: "production", seedAccountPassword: STRONG },
        false,
        reset,
      ),
    ).rejects.toThrow(/production/);
    expect(reset).not.toHaveBeenCalled();
  });

  it("writes nothing on a test database without SEED_ACCOUNT_PASSWORD", async () => {
    const fake = marked("test");
    const reset = vi.fn(async () => ({}) as never);
    await expect(
      resetSeededAccountPasswords(
        asDb(fake.db),
        { databaseUrl: REMOTE_URL, appEnv: "test" },
        false,
        reset,
      ),
    ).rejects.toThrow(/SEED_ACCOUNT_PASSWORD is required/);
    expect(reset).not.toHaveBeenCalled();
  });

  it("refuses the local password and a local database", async () => {
    const test = marked("test");
    const reset = vi.fn(async () => ({}) as never);
    await expect(
      resetSeededAccountPasswords(
        asDb(test.db),
        { databaseUrl: REMOTE_URL, appEnv: "test", seedAccountPassword: LOCAL_SEED_PASSWORD },
        false,
        reset,
      ),
    ).rejects.toThrow(/not the local password/);
    const local = fakeSeedDatabase({
      name: "auction_ci",
      mark: { environment: "local", database_name: "auction_ci" },
    });
    await expect(
      resetSeededAccountPasswords(asDb(local.db), { databaseUrl: LOCAL_URL }, false, reset),
    ).rejects.toThrow(/local database keeps the local password/);
    expect(reset).not.toHaveBeenCalled();
  });

  it("uses SEED_ACCOUNT_PASSWORD and the seeded emails on a test database", async () => {
    const fake = marked("test");
    const reset = vi.fn(async (..._args: unknown[]) => ({}) as never);
    await resetSeededAccountPasswords(
      asDb(fake.db),
      { databaseUrl: REMOTE_URL, appEnv: "test", seedAccountPassword: STRONG },
      true,
      reset as never,
    );
    expect(reset).toHaveBeenCalledWith(fake.db, {
      emails: seededAccountEmails(),
      password: STRONG,
      dryRun: true,
    });
  });

  it("is wired: main() goes through the guarded function", () => {
    const source = readFileSync(
      new URL("../runners/reset-seeded-passwords-cli.ts", import.meta.url),
      "utf8",
    );
    const main = source.slice(source.indexOf("async function main"));
    expect(main).toContain("resetSeededAccountPasswords(tx, env, dryRun)");
    expect(main).not.toContain("resetSeededPasswords(");
  });
});
