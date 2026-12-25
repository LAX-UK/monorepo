import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import { bidLargeConfirmationUse } from "@auction/db/schema";
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { DrizzleLargeBidConfirmationUseStore } from "./drizzle-large-bid-confirmation-use.store.js";

const OWNER_URL = process.env.DATABASE_URL;
const API_URL = process.env.DATABASE_URL_API;
const WORKER_URL = process.env.DATABASE_URL_WORKER;

/**
 * Single use of a large-bid confirmation token against Postgres. The store runs as the owner and as
 * `api_app` (the role that places bids), so a missing INSERT or SELECT grant fails here. `worker_app`
 * only reads and purges the table: it must not be able to claim a token, which is what lets the
 * worker's absentee replay run with no token service at all.
 */
describe.skipIf(!OWNER_URL)(
  "DrizzleLargeBidConfirmationUseStore (integration)",
  { timeout: 30_000 },
  () => {
    // biome-ignore lint/style/noNonNullAssertion: gated above
    const owner = createDb(OWNER_URL!);
    const store = new DrizzleLargeBidConfirmationUseStore();
    const used: string[] = [];
    const tokenId = () => {
      const id = `store-test-${randomUUID()}`;
      used.push(id);
      return id;
    };
    const stores: [string, Database][] = [
      ["owner", owner],
      ...(API_URL ? [["api_app", createDb(API_URL)] as [string, Database]] : []),
    ];

    afterAll(async () => {
      if (used.length > 0) {
        await owner
          .delete(bidLargeConfirmationUse)
          .where(inArray(bidLargeConfirmationUse.tokenId, used));
      }
    });

    // CI sets LARGE_BID_USE_REQUIRED_ROLES (comma separated) in the jobs that have those role URLs, so
    // a missing URL fails here and a role case cannot be skipped unnoticed.
    it("runs the role cases CI requires", () => {
      const required = (process.env.LARGE_BID_USE_REQUIRED_ROLES ?? "").split(",").filter(Boolean);
      const present = [...stores.map(([name]) => name), ...(WORKER_URL ? ["worker_app"] : [])];
      for (const role of required) expect(present).toContain(role);
    });

    describe.each(stores)("as %s", (_role, db) => {
      const claim = (id: string) =>
        db.transaction((tx) => store.claim(id, tx as unknown as Database));

      it("lets a token be used once and refuses it afterwards", async () => {
        const id = tokenId();
        expect(await claim(id)).toBe(true);
        expect(await claim(id)).toBe(false);
        expect(await claim(id)).toBe(false);
      });

      it("keeps tokens apart", async () => {
        const [a, b] = [tokenId(), tokenId()];
        expect(await claim(a)).toBe(true);
        expect(await claim(b)).toBe(true);
      });

      it("lets exactly one of many racing requests use the same token", async () => {
        const id = tokenId();
        const results = await Promise.all(Array.from({ length: 25 }, () => claim(id)));
        expect(results.filter(Boolean)).toHaveLength(1);
        expect(results.filter((won) => !won)).toHaveLength(24);
      });

      it("lets exactly one of two requests on different connections use the same token", async () => {
        const id = tokenId();
        // A second pool, so the two claims really are on different connections.
        const other = createDb(API_URL && _role === "api_app" ? API_URL : (OWNER_URL as string));
        const results = await Promise.all([
          claim(id),
          other.transaction((tx) => store.claim(id, tx as unknown as Database)),
        ]);
        expect(results.filter(Boolean)).toHaveLength(1);
      });

      it("gives the token back when the bid's transaction rolls back", async () => {
        const id = tokenId();
        await expect(
          db.transaction(async (tx) => {
            expect(await store.claim(id, tx as unknown as Database)).toBe(true);
            throw new Error("the bid was refused after the token was claimed");
          }),
        ).rejects.toThrow("refused after");
        expect(await claim(id)).toBe(true);
      });

      it("makes a waiting request wait for the first to finish, then lose when it commits", async () => {
        const id = tokenId();
        let release: () => void = () => undefined;
        const hold = new Promise<void>((resolve) => {
          release = resolve;
        });
        let firstHolds: () => void = () => undefined;
        const firstHeld = new Promise<void>((resolve) => {
          firstHolds = resolve;
        });
        const first = db.transaction(async (tx) => {
          const won = await store.claim(id, tx as unknown as Database);
          firstHolds();
          await hold;
          return won;
        });
        await firstHeld;
        const second = claim(id);
        // The second claim cannot decide while the first is open.
        const early = await Promise.race([
          second,
          new Promise((r) => setTimeout(() => r("waiting"), 300)),
        ]);
        expect(early).toBe("waiting");
        release();
        expect(await first).toBe(true);
        expect(await second).toBe(false);
      });
    });

    it.skipIf(!WORKER_URL)("never lets worker_app claim a token", async () => {
      // biome-ignore lint/style/noNonNullAssertion: gated above
      const worker = createDb(WORKER_URL!);
      const id = tokenId();
      const refused = await worker
        .transaction((tx) => store.claim(id, tx as unknown as Database))
        .then(
          () => null,
          (error: { cause?: { code?: string } }) => error,
        );
      // 42501: insufficient privilege.
      expect(refused?.cause?.code).toBe("42501");
    });
  },
);
