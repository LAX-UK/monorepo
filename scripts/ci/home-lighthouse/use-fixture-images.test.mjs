import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  FIXTURE_DIR,
  FIXTURE_IMAGES,
  FIXTURE_MEDIA,
  FIXTURE_ORIGIN,
  FIXTURE_PATHS,
  missingFixtures,
} from "./fixtures.mjs";
import { useFixtureImages } from "./use-fixture-images.mjs";

function fakeClient(saleIds, { failOn } = {}) {
  const queries = [];
  return {
    queries,
    async query(text, params) {
      queries.push({ text, params });
      if (failOn && text.includes(failOn)) throw new Error("boom");
      if (text.startsWith("select")) return { rows: saleIds.map((id) => ({ id })) };
      return { rows: [], rowCount: text.startsWith("update lot") ? 4 : 1 };
    },
  };
}

const updates = (client, table) =>
  client.queries.filter(({ text }) => text.startsWith(`update ${table} `));

test("every sale cover becomes fixture pictures", async () => {
  const client = fakeClient(["a", "b"]);
  await useFixtureImages(client);
  const sales = updates(client, "sale");
  assert.deepEqual(
    sales.map(({ params }) => params[0]),
    ["a", "b"],
  );
  for (const { text, params } of sales) {
    assert.match(text, /set cover_images = \$2/);
    assert.equal(params[1].length, 3);
    for (const image of params[1]) assert.ok(FIXTURE_IMAGES.includes(image), image);
  }
});

test("every sale's lots get a fixture picture", async () => {
  const client = fakeClient(["a", "b"]);
  const { lots } = await useFixtureImages(client);
  const lotUpdates = updates(client, "lot");
  assert.deepEqual(
    lotUpdates.map(({ params }) => params[0]),
    ["a", "b"],
  );
  for (const { text, params } of lotUpdates) {
    assert.match(text, /set images = \$2 where sale_id = \$1/);
    assert.equal(params[1].length, 1);
    assert.ok(FIXTURE_IMAGES.includes(params[1][0]));
  }
  assert.equal(lots, 8);
});

test("every artist portrait and hero picture becomes a fixture too", async () => {
  const client = fakeClient(["a"]);
  await useFixtureImages(client);
  const artists = updates(client, "artist_profile");
  assert.deepEqual(
    artists.map(({ text }) => text.match(/set (\w+) = \$1/)?.[1]),
    ["portrait_url", "hero_image_url"],
  );
  for (const { params } of artists) assert.ok(FIXTURE_IMAGES.includes(params[0]));
});

test("the pictures are on the fixture host that remotePatterns allows, under /demo/", () => {
  assert.equal(FIXTURE_ORIGIN, "https://test.lax.bid:8443");
  for (const image of FIXTURE_IMAGES) {
    const url = new URL(image);
    assert.equal(url.hostname, "test.lax.bid");
    assert.match(url.pathname, /^\/demo\//);
  }
});

test("the fixture files exist in the web app's public folder", () => {
  assert.deepEqual(missingFixtures(), []);
});

test("a failed update rolls the whole change back", async () => {
  const client = fakeClient(["a"], { failOn: "update lot" });
  await assert.rejects(useFixtureImages(client), /boom/);
  assert.equal(client.queries.at(-1).text, "rollback");
});

test("next.config.ts lets the image route fetch the fixture host on any port", async () => {
  const { readFileSync } = await import("node:fs");
  const config = readFileSync(new URL("../../../apps/web/next.config.ts", import.meta.url), "utf8");
  const entry =
    /\{\s*protocol: "https",\s*hostname: "test\.lax\.bid",\s*pathname: "\/demo\/\*\*",\s*\}/;
  assert.match(config, entry, "the test.lax.bid /demo/** pattern exists and names no port");
});

test("each fixture is recorded in media_asset under the URL the sales carry", async () => {
  const client = fakeClient(["a"]);
  await useFixtureImages(client);
  const rows = client.queries.filter(({ text }) => text.startsWith("insert into media_asset"));
  assert.deepEqual(
    rows.map(({ params }) => params[0]),
    FIXTURE_IMAGES,
  );
  for (const { params } of rows) {
    assert.ok(params[1] > 0 && params[2] > 0);
    assert.match(params[3], /^data:image\/jpeg;base64,/);
  }
});

/** Width and height from a JPEG's start-of-frame marker. */
function jpegSize(bytes) {
  let i = 2;
  while (i < bytes.length) {
    const marker = bytes[i + 1];
    const length = bytes.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { height: bytes.readUInt16BE(i + 5), width: bytes.readUInt16BE(i + 7) };
    }
    i += 2 + length;
  }
  throw new Error("no frame marker");
}

test("the recorded sizes are the files' real sizes", () => {
  for (const [index, path] of FIXTURE_PATHS.entries()) {
    const size = jpegSize(readFileSync(join(FIXTURE_DIR, path.split("/").at(-1))));
    assert.deepEqual(size, {
      width: FIXTURE_MEDIA[index].width,
      height: FIXTURE_MEDIA[index].height,
    });
  }
});
