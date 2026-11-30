import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { fakeSeedDatabase } from "../../testing/fake-seed-database.js";
import { LOCAL_SEED_PASSWORD } from "../shared/seed-target-guard.js";
import { seededAccountEmails } from "../shared/seeded-account-emails.js";
import { guardedSeededPasswordReset } from "./guarded-seeded-password-reset.js";

const REMOTE_URL = "postgresql://u:p@db-test-lon1.example.com:25060/defaultdb";
const LOCAL_URL = "postgresql://u:p@localhost:5432/auction_ci";
const STRONG = "s".repeat(24);

type Db = Parameters<typeof guardedSeededPasswordReset>[0];
const asDb = (db: unknown) => db as Db;
const marked = (environment: string) =>
  fakeSeedDatabase({ name: "defaultdb", mark: { environment, database_name: "defaultdb" } });

describe("seeded password reset guard", () => {
  it("writes nothing on an unmarked database", async () => {
    const fake = fakeSeedDatabase({ name: "defaultdb" });
    const reset = vi.fn(async () => ({}));
    await expect(
      guardedSeededPasswordReset(
        asDb(fake.db),
        { databaseUrl: REMOTE_URL, seedAccountPassword: STRONG },
        { dryRun: false },
        reset,
      ),
    ).rejects.toThrow(/not marked/);
    expect(reset).not.toHaveBeenCalled();
    expect(fake.wrote()).toBe(false);
  });

  it("writes nothing on production", async () => {
    const reset = vi.fn(async () => ({}));
    await expect(
      guardedSeededPasswordReset(
        asDb(marked("test").db),
        { databaseUrl: REMOTE_URL, appEnv: "production", seedAccountPassword: STRONG },
        { dryRun: false },
        reset,
      ),
    ).rejects.toThrow(/production/);
    expect(reset).not.toHaveBeenCalled();
  });

  it("writes nothing on a test database without SEED_ACCOUNT_PASSWORD", async () => {
    const reset = vi.fn(async () => ({}));
    await expect(
      guardedSeededPasswordReset(
        asDb(marked("test").db),
        { databaseUrl: REMOTE_URL, appEnv: "test" },
        { dryRun: false },
        reset,
      ),
    ).rejects.toThrow(/SEED_ACCOUNT_PASSWORD is required/);
    expect(reset).not.toHaveBeenCalled();
  });

  it("refuses the local password and a local database", async () => {
    const reset = vi.fn(async () => ({}));
    await expect(
      guardedSeededPasswordReset(
        asDb(marked("test").db),
        { databaseUrl: REMOTE_URL, appEnv: "test", seedAccountPassword: LOCAL_SEED_PASSWORD },
        { dryRun: false },
        reset,
      ),
    ).rejects.toThrow(/not the local password/);
    const local = fakeSeedDatabase({
      name: "auction_ci",
      mark: { environment: "local", database_name: "auction_ci" },
    });
    await expect(
      guardedSeededPasswordReset(
        asDb(local.db),
        { databaseUrl: LOCAL_URL },
        { dryRun: false },
        reset,
      ),
    ).rejects.toThrow(/local database keeps the local password/);
    expect(reset).not.toHaveBeenCalled();
  });

  it("hands the secret, the seeded emails and the dry-run flag to the reset on a test database", async () => {
    const reset = vi.fn(async (_input: unknown) => ({ ok: true }));
    const result = await guardedSeededPasswordReset(
      asDb(marked("test").db),
      { databaseUrl: REMOTE_URL, appEnv: "test", seedAccountPassword: STRONG },
      { dryRun: true },
      reset,
    );
    expect(result).toEqual({ ok: true });
    expect(reset).toHaveBeenCalledWith({
      emails: seededAccountEmails(),
      password: STRONG,
      dryRun: true,
    });
  });
});

describe("seeded account emails", () => {
  it("come from the seed definitions, once each, lower case", () => {
    const emails = seededAccountEmails();
    for (const email of [
      "admin@lax.bid",
      "collector@lax.bid",
      "staff-compliance@lax.bid",
      "check-admin@lax.bid",
    ]) {
      expect(emails).toContain(email);
    }
    expect(new Set(emails).size).toBe(emails.length);
    expect(emails.every((email) => email === email.toLowerCase())).toBe(true);
  });
});

describe("seeded password reset wiring", () => {
  const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

  it("the entry point goes through the guard and the issuer's command, not the database directly", () => {
    const source = read("../../../../../scripts/reset-seeded-passwords.ts");
    expect(source).toContain("guardedSeededPasswordReset(db, env, { dryRun }");
    expect(source).toContain("createAccountPasswordResetCommand(db)");
    expect(source).toContain("command.run(input)");
  });

  it("packages/db no longer writes identity tables for the reset", () => {
    expect(read("./guarded-seeded-password-reset.ts")).not.toMatch(/\.(update|delete|insert)\(/);
  });
});
