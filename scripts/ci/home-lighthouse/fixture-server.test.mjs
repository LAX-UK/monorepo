import assert from "node:assert/strict";
import test from "node:test";
import { fixtureFor } from "./fixture-server.mjs";
import { FIXTURE_PATHS } from "./fixtures.mjs";

test("the server answers the five fixture paths with their bytes", () => {
  for (const path of FIXTURE_PATHS) {
    const body = fixtureFor(path);
    assert.ok(body && body.length > 1000, path);
    assert.equal(body[0], 0xff);
    assert.equal(body[1], 0xd8);
  }
});

test("anything else is not served, including paths that climb out of the folder", () => {
  for (const path of ["/", "/demo/home-lighthouse/../../../package.json", "/demo/x.jpg"]) {
    assert.equal(
      fixtureFor(path, () => assert.fail("nothing is read")),
      null,
    );
  }
});
