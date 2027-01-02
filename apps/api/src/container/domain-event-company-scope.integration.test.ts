import { randomUUID } from "node:crypto";
import { closeDb, createDb } from "@auction/db";
import { domainEvent } from "@auction/db/schema";
import { createExportProviders } from "@auction/exports/providers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createExportProviderDeps } from "./create-export-provider-deps.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/** The export as this API builds it holds London Auction Xchange's and the shared events only. */
describe.skipIf(!HAS_DB)("domain event export by company (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
  const db = createDb(process.env.DATABASE_URL!);
  const aggregateType = `export_company_${randomUUID().slice(0, 8)}`;
  const scope = { aggregateType, aggregateId: aggregateType };

  beforeAll(async () => {
    await db.insert(domainEvent).values(
      ["payment.captured", "shop.order.paid"].map((eventType) => ({
        ...scope,
        eventType,
        payload: {},
        producer: "integration-test",
      })),
    );
  });

  afterAll(async () => {
    await closeDb(db);
  });

  it("counts and streams no London Art Exchange events", async () => {
    const deps = createExportProviderDeps(db, {} as never, false);
    const provider = createExportProviders(deps).get("domain-events");
    expect(await provider?.estimateCount({} as never, scope)).toBe(1);

    const rows = await deps.domainEvents.listRedacted({ ...scope, limit: 10, includePii: false });
    expect(rows.map((row) => row.eventType)).toEqual(["payment.captured"]);
  });
});
