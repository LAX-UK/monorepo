/**
 * The pictures the measured sales show. They are served by the web app itself from
 * `apps/web/public`, so the largest contentful paint never waits on the public internet.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "../../../apps/web/public");

export const FIXTURE_IMAGES = ["a", "b", "c", "d", "e"].map(
  (key) => `/demo/home-lighthouse/fixture-${key}.jpg`,
);

/** `count` fixture pictures, starting at `offset` and wrapping, so neighbours differ. */
export function fixtureImages(offset, count) {
  return Array.from(
    { length: count },
    (_, i) => FIXTURE_IMAGES[(offset + i) % FIXTURE_IMAGES.length],
  );
}

/** The fixture paths whose file is missing from the web app's public folder. */
export function missingFixtures() {
  return FIXTURE_IMAGES.filter((path) => !existsSync(join(publicDir, path)));
}
