import { randomUUID } from "node:crypto";
import { createIdentityDb } from "@auction/identity-db";
import { user, verification } from "@auction/identity-db/schema";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createPasswordResetSessionRevoker } from "../container/create-password-reset-session-revoker.js";
import { DrizzleTrustedDeviceRepository } from "./drizzle-trusted-device.repository.js";

const DATABASE_URL = process.env.DATABASE_URL;
const run = randomUUID().slice(0, 8);
const later = new Date(Date.now() + 86_400_000);

describe.skipIf(!DATABASE_URL)("trusted browsers (Postgres)", () => {
  const db = DATABASE_URL ? createIdentityDb(DATABASE_URL) : undefined;
  const ids: string[] = [];

  async function person(label: string): Promise<string> {
    if (!db) throw new Error("no database");
    const id = `td-${run}-${label}`;
    ids.push(id);
    const at = new Date();
    await db.insert(user).values({
      id,
      name: id,
      email: `${id}@example.test`,
      createdAt: at,
      updatedAt: at,
    });
    return id;
  }

  async function record(identifier: string, value: string) {
    if (!db) throw new Error("no database");
    await db.insert(verification).values({ id: randomUUID(), identifier, value, expiresAt: later });
  }

  const identifiersOf = async (value: string) =>
    (
      await db
        ?.select({ identifier: verification.identifier })
        .from(verification)
        .where(eq(verification.value, value))
    )?.map((row) => row.identifier) ?? [];

  beforeAll(() => {
    expect(db).toBeDefined();
  });

  afterAll(async () => {
    if (!db || ids.length === 0) return;
    await db.delete(verification).where(inArray(verification.value, ids));
    await db.delete(user).where(inArray(user.id, ids));
  });

  it("ends every trusted browser of one person and nothing else", async () => {
    if (!db) return;
    const ann = await person("ann");
    const ben = await person("ben");
    await record(`trust-device-${run}-a1`, ann);
    await record(`trust-device-${run}-a2`, ann);
    await record(`2fa-${run}-a`, ann);
    await record(`trust-device-${run}-b1`, ben);

    const ended = await new DrizzleTrustedDeviceRepository(db).revokeAll(null, ann);

    expect(ended).toBe(2);
    expect(await identifiersOf(ann)).toEqual([`2fa-${run}-a`]);
    expect(await identifiersOf(ben)).toEqual([`trust-device-${run}-b1`]);
  });

  it("ends them in the transaction of the change that needs it, and rolls back with it", async () => {
    if (!db) return;
    const cat = await person("cat");
    await record(`trust-device-${run}-c1`, cat);
    const repository = new DrizzleTrustedDeviceRepository(db);

    await expect(
      db.transaction(async (transaction) => {
        await repository.revokeAll(transaction, cat);
        throw new Error("change failed");
      }),
    ).rejects.toThrow("change failed");

    expect(await identifiersOf(cat)).toEqual([`trust-device-${run}-c1`]);
  });

  it("is ended by a password reset together with the sign-ins", async () => {
    if (!db) return;
    const dan = await person("dan");
    await record(`trust-device-${run}-d1`, dan);
    const endSignIns = createPasswordResetSessionRevoker({
      db,
      logout: { revokeSubject: vi.fn(async () => 0) },
      identityEventPublisher: { publish: vi.fn(async () => undefined) } as never,
    });

    await endSignIns(dan);

    expect(await identifiersOf(dan)).toEqual([]);
  });
});
