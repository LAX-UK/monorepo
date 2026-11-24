/**
 * The pictures the measured sales show, and where the job serves them.
 *
 * The files live in `apps/web/public/demo/home-lighthouse`. The page loads every picture through
 * the web app's image route (`/_next/image`), which only fetches from the hosts in
 * `next.config.ts` `remotePatterns`. `test.lax.bid` under `/demo/**` is one of them, so the job
 * points that name at 127.0.0.1 (/etc/hosts on the runner) and serves the fixtures there over
 * HTTPS with a throwaway certificate (fixture-server.mjs). Nothing in the app changes, and no
 * picture is fetched from the public internet. If the hosts entry is missing, the fetch goes to
 * the real host on a port it does not serve and fails, so a broken setup cannot pass unnoticed.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const FIXTURE_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../apps/web/public/demo/home-lighthouse",
);

export const FIXTURE_HOSTNAME = "test.lax.bid";
export const FIXTURE_PORT = 8443;
export const FIXTURE_ORIGIN = `https://${FIXTURE_HOSTNAME}:${FIXTURE_PORT}`;

/** The served path of each fixture, under the `/demo/**` prefix `remotePatterns` allows. */
export const FIXTURE_PATHS = ["a", "b", "c", "d", "e"].map(
  (key) => `/demo/home-lighthouse/fixture-${key}.jpg`,
);

/** The absolute URLs written into the seeded sales and lots. */
export const FIXTURE_IMAGES = FIXTURE_PATHS.map((path) => `${FIXTURE_ORIGIN}${path}`);

/** `count` fixture pictures, starting at `offset` and wrapping, so neighbours differ. */
export function fixtureImages(offset, count) {
  return Array.from(
    { length: count },
    (_, i) => FIXTURE_IMAGES[(offset + i) % FIXTURE_IMAGES.length],
  );
}

/** The fixture paths whose file is missing from the web app's public folder. */
export function missingFixtures() {
  return FIXTURE_PATHS.filter((path) => !existsSync(join(FIXTURE_DIR, path.split("/").at(-1))));
}

/**
 * Each fixture's size and blur preview, as the worker would record them in `media_asset`. The
 * API shows a sale cover only for a picture it has measured, so the job writes these rows too.
 * fixtures.test.mjs checks the sizes against the files.
 */
export const FIXTURE_MEDIA = [
  {
    width: 1200,
    height: 800,
    blurDataURL:
      "data:image/jpeg;base64,/9j/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAHAAoDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAXEAADAQAAAAAAAAAAAAAAAAAAARVR/8QAFAEBAAAAAAAAAAAAAAAAAAAAA//EABcRAAMBAAAAAAAAAAAAAAAAAAACE1H/2gAMAwEAAhEDEQA/AJuq9YqvWAHNRrPp/9k=",
  },
  {
    width: 1200,
    height: 800,
    blurDataURL:
      "data:image/jpeg;base64,/9j/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAHAAoDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAXEAADAQAAAAAAAAAAAAAAAAAAARRR/8QAFAEBAAAAAAAAAAAAAAAAAAAAAv/EABgRAAIDAAAAAAAAAAAAAAAAAAABAhIT/9oADAMBAAIRAxEAPwCStesWvQB6SBRH/9k=",
  },
  {
    width: 1200,
    height: 800,
    blurDataURL:
      "data:image/jpeg;base64,/9j/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAHAAoDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAXEAADAQAAAAAAAAAAAAAAAAAAARVR/8QAFAEBAAAAAAAAAAAAAAAAAAAAAv/EABYRAAMAAAAAAAAAAAAAAAAAAAABEv/aAAwDAQACEQMRAD8Amqj1io9YAIQZR//Z",
  },
  {
    width: 1200,
    height: 800,
    blurDataURL:
      "data:image/jpeg;base64,/9j/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAHAAoDASIAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAAAAEG/8QAFxAAAwEAAAAAAAAAAAAAAAAAAAEVUf/EABUBAQEAAAAAAAAAAAAAAAAAAAED/8QAGBEAAgMAAAAAAAAAAAAAAAAAAAECERP/2gAMAwEAAhEDEQA/AMvSestN6wBtlNJH/9k=",
  },
  {
    width: 1200,
    height: 800,
    blurDataURL:
      "data:image/jpeg;base64,/9j/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAHAAoDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAYEAACAwAAAAAAAAAAAAAAAAAAAQIWUf/EABQBAQAAAAAAAAAAAAAAAAAAAAP/xAAXEQADAQAAAAAAAAAAAAAAAAAAAhNR/9oADAMBAAIRAxEAPwCRYZaxYZawAIJglGP/2Q==",
  },
];
