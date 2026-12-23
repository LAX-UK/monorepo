import type { Database } from "@auction/db";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { DrizzleMarketingConsentRecordRepository } from "./drizzle-marketing-consent-record.repository.js";

type Sql = Parameters<PgDialect["sqlToQuery"]>[0];

const dialect = new PgDialect();
const text = (clause: Sql) => dialect.sqlToQuery(clause);

const CHOSEN = new Date("2026-12-01T10:00:00.000Z");
const ROW = {
  id: "11111111-1111-4111-8111-111111111111",
  subjectId: "subject-1",
  actionKind: "payment",
  actionId: "pay-1",
  consentVersion: 1,
  consentChosenAt: CHOSEN,
  marketingOffered: true,
  fbp: "fb.1.1.2",
  fbc: null,
  capturedAt: new Date("2026-12-22T09:00:00.000Z"),
  revokedAt: null,
  revokedReason: null,
  usedAt: null,
};

/** A db whose insert/update/select chains record what they were given and answer with `rows`. */
function fakeDb(rows: unknown[]) {
  const seen: {
    values?: Record<string, unknown>;
    conflict?: { target: unknown; set: Record<string, unknown> };
    set?: Record<string, unknown>;
    where?: Sql;
  } = {};
  const chain: Record<string, unknown> = {
    values: (v: Record<string, unknown>) => {
      seen.values = v;
      return chain;
    },
    onConflictDoUpdate: (c: { target: unknown; set: Record<string, unknown> }) => {
      seen.conflict = c;
      return chain;
    },
    set: (s: Record<string, unknown>) => {
      seen.set = s;
      return chain;
    },
    from: () => chain,
    where: (w: Sql) => {
      seen.where = w;
      return chain;
    },
    orderBy: () => chain,
    for: async () => rows,
    limit: async () => rows,
    returning: async () => rows,
  };
  const db: Record<string, unknown> = {
    insert: () => chain,
    update: () => chain,
    select: () => chain,
  };
  db.transaction = async (fn: (tx: unknown) => unknown) => fn(db);
  return { repo: new DrizzleMarketingConsentRecordRepository(db as unknown as Database), seen };
}

describe("DrizzleMarketingConsentRecordRepository", () => {
  describe("upsert", () => {
    const input = {
      subjectId: "subject-1",
      action: { kind: "payment", id: "pay-1" } as const,
      consentVersion: 1,
      consentChosenAt: CHOSEN,
      marketingOffered: true,
      fbp: "fb.1.1.2",
      fbc: null,
    };

    it("writes the choice against the action and returns it", async () => {
      const { repo, seen } = fakeDb([ROW]);
      const record = await repo.upsert(input);
      expect(seen.values).toMatchObject({
        subjectId: "subject-1",
        actionKind: "payment",
        actionId: "pay-1",
        consentVersion: 1,
        consentChosenAt: CHOSEN,
        marketingOffered: true,
        fbp: "fb.1.1.2",
        fbc: null,
      });
      expect(record).toMatchObject({
        id: ROW.id,
        action: { kind: "payment", id: "pay-1" },
        capturedAt: ROW.capturedAt,
        revokedAt: null,
      });
    });

    it("conflicts on the action and lets the latest start replace the record", async () => {
      const { repo, seen } = fakeDb([ROW]);
      await repo.upsert(input);
      const target = seen.conflict?.target as { name: string }[];
      expect(target.map((c) => c.name)).toEqual(["action_kind", "action_id"]);
      const set = seen.conflict?.set ?? {};
      expect(set).toMatchObject({
        subjectId: "subject-1",
        consentChosenAt: CHOSEN,
        fbp: "fb.1.1.2",
      });
      expect(text(set.capturedAt as Sql).sql).toBe("now()");
      expect(set.revokedAt).toBeNull();
      expect(set.revokedReason).toBeNull();
      expect(set).not.toHaveProperty("usedAt");
      expect(set).not.toHaveProperty("actionKind");
      expect(set).not.toHaveProperty("actionId");
    });
  });

  it("finds a record by action and answers null when there is none", async () => {
    const found = fakeDb([ROW]);
    expect(await found.repo.findByAction({ kind: "payment", id: "pay-1" })).toMatchObject({
      action: { kind: "payment", id: "pay-1" },
      subjectId: "subject-1",
    });
    const query = text(found.seen.where as Sql);
    expect(query.sql).toContain('"action_kind" = $1');
    expect(query.sql).toContain('"action_id" = $2');
    expect(query.params).toEqual(["payment", "pay-1"]);

    expect(await fakeDb([]).repo.findByAction({ kind: "kyc_session", id: "k" })).toBeNull();
  });

  it("revokes only the open records of the person and counts them", async () => {
    const { repo, seen } = fakeDb([{ id: "a" }, { id: "b" }]);
    const chosenBefore = new Date("2026-12-10T09:00:00.000Z");
    expect(await repo.revokeAllFor("subject-1", "withdrawn", chosenBefore)).toBe(2);
    expect(seen.set).toMatchObject({ revokedReason: "withdrawn", revokedAt: chosenBefore });
    const query = text(seen.where as Sql);
    expect(query.sql).toContain('"subject_id" = $1');
    expect(query.sql).toContain('"revoked_at" is null');
    expect(query.sql).toContain('"consent_chosen_at" < $2');
    expect(query.params).toEqual(["subject-1", chosenBefore.toISOString()]);
    expect(await fakeDb([]).repo.revokeAllFor("subject-1", "erased", chosenBefore)).toBe(0);
  });

  it("revokes one action's record if it is open", async () => {
    const hit = fakeDb([{ id: "a" }]);
    expect(
      await hit.repo.revokeForAction({ kind: "payment_group", id: "g1" }, "denied_on_restart"),
    ).toBe(true);
    expect(hit.seen.set).toMatchObject({ revokedReason: "denied_on_restart" });
    const query = text(hit.seen.where as Sql);
    expect(query.sql).toContain('"revoked_at" is null');
    expect(query.params).toEqual(["payment_group", "g1"]);
    expect(
      await fakeDb([]).repo.revokeForAction({ kind: "payment_group", id: "g1" }, "withdrawn"),
    ).toBe(false);
  });

  it("marks a record used only while it is open and unused", async () => {
    const hit = fakeDb([{ id: "a" }]);
    expect(await hit.repo.markUsed({ kind: "kyc_session", id: "k1" })).toBe(true);
    expect(text(hit.seen.set?.usedAt as Sql).sql).toBe("now()");
    const query = text(hit.seen.where as Sql);
    expect(query.sql).toContain('"revoked_at" is null');
    expect(query.sql).toContain('"used_at" is null');
    expect(await fakeDb([]).repo.markUsed({ kind: "kyc_session", id: "k1" })).toBe(false);
  });
});
