import { randomUUID } from "node:crypto";
import { createDb } from "@auction/db";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DrizzleMediaAssetProcessorRepository } from "./drizzle-media-asset-processor.repository.js";

const ownerUrl = process.env.MIGRATION_TEST_DATABASE_URL;

describe.skipIf(!ownerUrl)(
  "DrizzleMediaAssetProcessorRepository.listUnmeasuredExternalLotPictures",
  () => {
    const tag = randomUUID().slice(0, 8);
    const entityId = randomUUID();
    const lotId = randomUUID();
    const kept = `https://pictures.test/${tag}/kept.jpg`;
    const failed = `https://pictures.test/${tag}/failed.jpg`;
    let owner: pg.Pool;

    beforeAll(async () => {
      if (!ownerUrl) throw new Error("MIGRATION_TEST_DATABASE_URL is required");
      owner = new pg.Pool({ connectionString: ownerUrl });
      const user = await owner.query<{ id: string }>(
        `insert into "user" (id, email, name, created_at, updated_at) values (gen_random_uuid(), $1, 'Picture Test', now(), now()) returning id`,
        [`pictures-${tag}@example.test`],
      );
      await owner.query(
        `insert into legal_entity (id, display_name, kind, subkind, created_by_user_id)
       values ($1, 'Picture seller', 'organisation', 'company', $2)`,
        [entityId, user.rows[0]?.id],
      );
      await owner.query(
        `insert into lot (id, title, auction_type, starting_price, current_price, start_time, end_time,
                        seller_legal_entity_id, images)
       values ($1, 'Picture lot', 'english', 10, 10, now(), now() + interval '1 day', $2, $3)`,
        [lotId, entityId, [kept]],
      );
      await owner.query(
        `insert into lot (id, title, auction_type, starting_price, current_price, start_time, end_time,
                        seller_legal_entity_id, images)
       values (gen_random_uuid(), 'Picture lot 2', 'english', 10, 10, now(), now() + interval '1 day', $1, $2)`,
        [entityId, [failed]],
      );
    });

    afterAll(async () => {
      if (!owner) return;
      await owner.query("delete from lot where seller_legal_entity_id = $1", [entityId]);
      await owner.query("delete from legal_entity where id = $1", [entityId]);
      await owner.query(`delete from "user" where email = $1`, [`pictures-${tag}@example.test`]);
      await owner.end();
    });

    it("skips pictures the caller excludes after a failed fetch", async () => {
      // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
      const repository = new DrizzleMediaAssetProcessorRepository(createDb(ownerUrl!));

      const urls = await repository.listUnmeasuredExternalLotPictures(1000, [
        failed,
        "https://x.test/other.jpg",
      ]);

      expect(urls).toContain(kept);
      expect(urls).not.toContain(failed);
    });

    it("returns every unmeasured picture when nothing is excluded", async () => {
      // biome-ignore lint/style/noNonNullAssertion: gated by skipIf
      const repository = new DrizzleMediaAssetProcessorRepository(createDb(ownerUrl!));

      const urls = await repository.listUnmeasuredExternalLotPictures(1000, []);

      expect(urls).toEqual(expect.arrayContaining([kept, failed]));
    });
  },
);
