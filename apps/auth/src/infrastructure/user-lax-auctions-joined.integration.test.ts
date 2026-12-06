import { randomUUID } from "node:crypto";
import { type AuthPorts, createAuth } from "@auction/auth";
import { createIdentityAuthPorts, createIdentityDb } from "@auction/identity-db";
import { identityLifecycleOutbox, subjectLegalAcceptance, user } from "@auction/identity-db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { buildDrizzleDatabase } from "./build-drizzle-database.js";
import { createDrizzleIdentityEventPublisher } from "./drizzle-identity-event-publisher.js";

/**
 * A sign-up that came from the LAX Auctions pages stores the "joined" event in the same
 * transaction as the user row. The failure is forced in the database itself (a trigger that refuses
 * the event), so the test covers the real rollback and not a stubbed call.
 */
const DATABASE_URL = process.env.DATABASE_URL;
const BASE_URL = "http://localhost:3001";
const PASSWORD = `Pw-${randomUUID()}`;
const TRIGGER = "test_refuse_lax_auctions_joined";
const JOINED = "user.lax_auctions_joined";

describe.skipIf(!DATABASE_URL)(
  "sign-up from LAX Auctions stores the joined event with the account",
  () => {
    const db = DATABASE_URL ? createIdentityDb(DATABASE_URL) : undefined;
    const emails: string[] = [];

    function buildAuth() {
      if (!db) throw new Error("DATABASE_URL is required");
      const ports: AuthPorts = {
        ...createIdentityAuthPorts(db),
        email: undefined,
        securityNotices: { notify: async () => undefined },
        sms: undefined,
        events: undefined,
        credentialEmail: { send: async () => undefined },
      };
      return createAuth({
        database: buildDrizzleDatabase(db, undefined, createDrizzleIdentityEventPublisher(db)),
        ports,
        secret: "lax-auctions-joined-test-secret-0123456789",
        baseURL: BASE_URL,
        issuerURL: BASE_URL,
        allowInsecureCookies: true,
      });
    }

    async function post(path: string, body: Record<string, unknown>) {
      return buildAuth().handler(
        new Request(`${BASE_URL}/api/auth/${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: BASE_URL },
          body: JSON.stringify(body),
        }),
      );
    }

    async function signUp(extra: Record<string, unknown>, email?: string) {
      const address = email ?? `joined-${randomUUID()}@example.test`;
      if (!emails.includes(address)) emails.push(address);
      const response = await post("sign-up/email", {
        name: "Joined Test",
        email: address,
        password: PASSWORD,
        ...extra,
      });
      return { email: address, response };
    }

    async function userByEmail(email: string) {
      if (!db) throw new Error("DATABASE_URL is required");
      const [row] = await db
        .select({ id: user.id, createdAt: user.createdAt })
        .from(user)
        .where(eq(user.email, email));
      return row;
    }

    async function joinedRows(subjectId: string) {
      if (!db) throw new Error("DATABASE_URL is required");
      return db
        .select()
        .from(identityLifecycleOutbox)
        .where(
          and(
            eq(identityLifecycleOutbox.aggregateType, "user"),
            eq(identityLifecycleOutbox.aggregateId, subjectId),
            eq(identityLifecycleOutbox.eventType, JOINED),
          ),
        );
    }

    afterAll(async () => {
      if (!db) return;
      await db.execute(sql.raw(`DROP TRIGGER IF EXISTS ${TRIGGER} ON identity_lifecycle_outbox`));
      await db.execute(sql.raw("DROP FUNCTION IF EXISTS test_refuse_lax_auctions_joined_fn()"));
      if (emails.length === 0) return;
      const rows = await db.select({ id: user.id }).from(user).where(inArray(user.email, emails));
      const ids = rows.map((row) => row.id);
      if (ids.length === 0) return;
      await db.delete(subjectLegalAcceptance).where(inArray(subjectLegalAcceptance.subjectId, ids));
      await db
        .delete(identityLifecycleOutbox)
        .where(inArray(identityLifecycleOutbox.aggregateId, ids));
      await db.delete(user).where(inArray(user.id, ids));
    });

    it("writes one event, with ids and the creation time only, for an email sign-up", async () => {
      const { email, response } = await signUp({
        legalAcceptance: { product: "bid" },
        signUpVia: "lax_auctions",
      });
      expect(response.status).toBe(200);
      const created = await userByEmail(email);
      expect(created).toBeDefined();
      const rows = await joinedRows(created?.id ?? "");
      expect(rows).toHaveLength(1);
      expect(rows[0]?.payload).toEqual({
        schemaVersion: 1,
        subjectId: created?.id,
        joinedAt: created?.createdAt.toISOString(),
      });
      expect(JSON.stringify(rows[0]?.payload)).not.toContain(email);
    });

    it("writes at most one event per account even when published again", async () => {
      if (!db) throw new Error("DATABASE_URL is required");
      const { email } = await signUp({ signUpVia: "lax_auctions" });
      const created = await userByEmail(email);
      const publisher = createDrizzleIdentityEventPublisher(db);
      for (let attempt = 0; attempt < 2; attempt++) {
        await publisher.publish({
          type: JOINED,
          userId: created?.id ?? "",
          joinedAt: new Date(),
        });
      }
      expect(await joinedRows(created?.id ?? "")).toHaveLength(1);
      // The database itself refuses a second row, whoever writes it.
      await expect(
        db.insert(identityLifecycleOutbox).values({
          aggregateType: "user",
          aggregateId: created?.id ?? "",
          eventType: JOINED,
          payload: {},
          producer: "test",
        }),
      ).rejects.toThrow();
    });

    it("writes no event for a sign-up without the marker, or with another value", async () => {
      for (const extra of [
        { legalAcceptance: { product: "bid" } },
        { legalAcceptance: { product: "bid" }, signUpVia: "other" },
        {},
      ]) {
        const { email, response } = await signUp(extra);
        expect(response.status).toBe(200);
        const created = await userByEmail(email);
        expect(await joinedRows(created?.id ?? "")).toHaveLength(0);
      }
    });

    it("marks nothing when the marker rides on a sign-in to an existing account", async () => {
      const { email } = await signUp({});
      const created = await userByEmail(email);
      await post("sign-in/email", { email, password: PASSWORD, signUpVia: "lax_auctions" });
      await signUp({ signUpVia: "lax_auctions" }, email);
      expect(await joinedRows(created?.id ?? "")).toHaveLength(0);
    });

    it("leaves no user row when the event cannot be written", async () => {
      if (!db) throw new Error("DATABASE_URL is required");
      await db.execute(
        sql.raw(`CREATE OR REPLACE FUNCTION test_refuse_lax_auctions_joined_fn() RETURNS trigger AS $$
        BEGIN
          IF NEW.event_type = '${JOINED}' THEN RAISE EXCEPTION 'forced joined insert failure'; END IF;
          RETURN NEW;
        END; $$ LANGUAGE plpgsql`),
      );
      await db.execute(
        sql.raw(`CREATE TRIGGER ${TRIGGER} BEFORE INSERT ON identity_lifecycle_outbox
        FOR EACH ROW EXECUTE FUNCTION test_refuse_lax_auctions_joined_fn()`),
      );
      try {
        const { email, response } = await signUp({
          legalAcceptance: { product: "bid" },
          signUpVia: "lax_auctions",
        });
        expect(response.status).toBeGreaterThanOrEqual(400);
        expect(await userByEmail(email)).toBeUndefined();
      } finally {
        await db.execute(sql.raw(`DROP TRIGGER IF EXISTS ${TRIGGER} ON identity_lifecycle_outbox`));
      }
    });
  },
);
