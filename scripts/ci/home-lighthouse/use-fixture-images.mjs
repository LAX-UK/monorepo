#!/usr/bin/env node
/**
 * Points every seeded sale's cover, every lot's pictures and every artist's portrait and hero
 * picture at the local fixtures
 * (fixtures.mjs), and records each fixture in `media_asset` (size and blur preview) as the worker
 * would after an upload: the API leaves a cover out unless its picture has that row. The job
 * runs this once, after the seed and before the stack starts, so no read the web app caches ever
 * carries a seed picture from the public internet. Needs DATABASE_URL.
 */
import pg from "pg";
import { FIXTURE_IMAGES, FIXTURE_MEDIA, fixtureImages } from "./fixtures.mjs";

/** `client` is a connected pg client; returns how many sales and lots now show fixtures. */
export async function useFixtureImages(client) {
  try {
    await client.query("begin");
    for (const [index, key] of FIXTURE_IMAGES.entries()) {
      const { width, height, blurDataURL } = FIXTURE_MEDIA[index];
      await client.query(
        `insert into media_asset (key, width, height, blur_data_url) values ($1, $2, $3, $4)
         on conflict (key) do update
           set width = excluded.width, height = excluded.height,
               blur_data_url = excluded.blur_data_url`,
        [key, width, height, blurDataURL],
      );
    }
    const { rows } = await client.query(
      "select id from sale where is_test = false and deleted_at is null order by id",
    );
    let lots = 0;
    for (const [index, { id }] of rows.entries()) {
      await client.query("update sale set cover_images = $2 where id = $1", [
        id,
        fixtureImages(index, 3),
      ]);
      const result = await client.query("update lot set images = $2 where sale_id = $1", [
        id,
        fixtureImages(index, 1),
      ]);
      lots += result.rowCount ?? 0;
    }
    // The header's Artists menu names artist pictures in every page it draws, so they are
    // fixtures too.
    const [portrait, hero] = fixtureImages(0, 2);
    await client.query(
      "update artist_profile set portrait_url = $1 where portrait_url is not null",
      [portrait],
    );
    await client.query(
      "update artist_profile set hero_image_url = $1 where hero_image_url is not null",
      [hero],
    );
    await client.query("commit");
    return { sales: rows.length, lots };
  } catch (err) {
    await client.query("rollback");
    throw err;
  }
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const { sales, lots } = await useFixtureImages(client);
    console.log(`${sales} sale cover(s) and ${lots} lot(s) now show the fixture pictures.`);
  } finally {
    await client.end();
  }
}
