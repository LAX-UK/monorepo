import { DEPARTMENTS as DOMAIN_DEPARTMENTS } from "@auction/domain";
import { describe, expect, it } from "vitest";
import { ensureDepartments } from "./demo-full-seed.js";
import { DEPARTMENTS } from "./demo-full-works.js";

type Insert = { values: Record<string, unknown>; onConflict: "nothing" | "update"; set?: unknown };

/** A db that records the category inserts and updates, so the seed loop runs without Postgres. */
function recordingDb() {
  const inserts: Insert[] = [];
  const updates: unknown[] = [];
  const db = {
    insert: () => ({
      values: (values: Record<string, unknown>) => ({
        onConflictDoNothing: () => inserts.push({ values, onConflict: "nothing" }),
        onConflictDoUpdate: ({ set }: { set: unknown }) =>
          inserts.push({ values, onConflict: "update", set }),
      }),
    }),
    update: () => ({
      set: (set: unknown) => ({ where: () => updates.push(set) }),
    }),
  };
  return { db: db as never, inserts, updates };
}

describe("ensureDepartments", () => {
  it("gives every department outside the demo's twelve its category, un-archived on every run", async () => {
    const { db, inserts } = recordingDb();
    await ensureDepartments(db, { categoryIdBySlug: new Map() } as never);
    const demoSlugs = new Set<string>(DEPARTMENTS.map((d) => d.slug));
    const extras = DOMAIN_DEPARTMENTS.filter((d) => !demoSlugs.has(d.slug));
    expect(extras.map((d) => d.slug)).toEqual(["jewellery", "handbags-accessories"]);
    for (const department of extras) {
      const row = inserts.find((i) => i.values.slug === department.slug);
      expect(row?.values.name).toBe(department.label);
      expect(row?.onConflict).toBe("update");
      expect(row?.set).toEqual({ archived: false });
    }
  });
});
