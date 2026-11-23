import { createDb } from "@auction/db";
import { DrizzleZohoCatalogueMigrationStore } from "@auction/persistence/repositories";
import pg from "pg";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;
const workerUrl = process.env.DATABASE_URL_WORKER;

/** Final recheck 2: the SQL cycle rule and latestRun({ ran }) against Postgres, as worker_app. */
describe.skipIf(!ownerUrl || !workerUrl)("recheck 2: cycle SQL (Postgres, worker_app)", () => {
  const owner = new pg.Client({ connectionString: ownerUrl });
  const store = new DrizzleZohoCatalogueMigrationStore(createDb(workerUrl as string));
  let t = Date.parse("2030-01-01T00:00:00Z");
  const at = () => {
    t += 1000;
    return new Date(t);
  };

  beforeEach(async () => {
    if (!(owner as unknown as { _connected?: boolean })._connected) await owner.connect();
    await owner.query(
      "truncate zoho_catalogue_migration_journal, zoho_catalogue_migration_outcome, zoho_catalogue_migration_run",
    );
  });
  afterAll(async () => {
    await owner.end();
  });

  async function apply(before: number) {
    const runId = `migrate:apply:${t}`;
    await store.startRun({ runId, step: "migrate_apply", startedAt: at() });
    await store.journalPlanned(
      [
        {
          runId,
          laxArtworkId: "listing-2",
          targetKind: "print_run",
          targetRef: "7000000002",
          field: "Total_Edition_Quantity",
          before,
          planned: null,
        },
      ],
      at(),
    );
    await store.finishRun(runId, { status: "finished", finishedAt: at(), summary: {} });
    return runId;
  }
  async function revert(
    status: "finished" | "failed" | "refused" | "running",
    summary: Record<string, unknown>,
  ) {
    const runId = `revert:apply:${t}`;
    await store.startRun({ runId, step: "revert_apply", startedAt: at() });
    if (status !== "running") await store.finishRun(runId, { status, finishedAt: at(), summary });
    return runId;
  }
  const cycle = async () => (await store.journalOfCurrentCycle()).map((j) => j.before);

  it("S1 revert with restoreErrors 1 does not close; a later clean one does", async () => {
    await apply(40);
    await revert("failed", { restoreErrors: 1 });
    expect(await cycle()).toEqual([40]);
    await revert("finished", { restoreErrors: 0 });
    await apply(41);
    expect(await cycle()).toEqual([41]);
  });

  it("S2 failed with restoreErrors 0 closes; failed with only an error, a string '0', or a refused run do not", async () => {
    await apply(40);
    await revert("failed", { error: "boom" });
    await revert("failed", { restoreErrors: "0" });
    await revert("refused", { restoreErrors: 0 });
    await apply(41);
    expect(await cycle()).toEqual([40, 41]);
    await revert("failed", { restoreErrors: 0, error: "mirror" });
    await apply(42);
    expect(await cycle()).toEqual([42]);
  });

  it("S3 a revert still running does not close the cycle", async () => {
    await apply(40);
    await revert("running", {});
    await apply(41);
    expect(await cycle()).toEqual([40, 41]);
  });

  it("S4 latestRun({ ran: true }) skips refused reverts; without it the refused one is returned", async () => {
    const failed = await revert("failed", { restoreErrors: 2 });
    const refused = await revert("refused", {});
    expect((await store.latestRun("revert_apply"))?.runId).toBe(refused);
    const ran = await store.latestRun("revert_apply", { ran: true });
    expect(ran?.runId).toBe(failed);
    expect(ran?.summary.restoreErrors).toBe(2);
  });

  it("S5 reverts after the latest apply do not shift the cycle (re-run revert reads the same cycle)", async () => {
    await apply(40);
    await revert("finished", { restoreErrors: 0 });
    expect(await cycle()).toEqual([40]);
    await revert("finished", { restoreErrors: 0 });
    expect(await cycle()).toEqual([40]);
  });
});
