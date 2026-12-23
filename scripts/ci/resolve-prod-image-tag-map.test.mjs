import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildProdTagMap, listRegistryImageComponents } from "./resolve-prod-image-tag-map.mjs";

const sha = "a".repeat(40);
const image = (name) => ({
  registry_type: "DOCR",
  registry: "lax-bid",
  repository: `lax-prod-${name}`,
  tag: "b".repeat(40),
});

const spec = {
  services: ["account", "api", "auth", "clamav", "event", "web", "ws"].map((name) => ({
    name,
    image: image(name),
  })),
  workers: [{ name: "worker", image: image("worker") }],
  jobs: [{ name: "migrate", kind: "PRE_DEPLOY", image: image("migrate") }],
};

describe("buildProdTagMap", () => {
  it("maps every image component of the spec, including auth, account and event", () => {
    const map = buildProdTagMap(spec, sha);
    assert.deepEqual(Object.keys(map).sort(), [
      "account",
      "api",
      "auth",
      "clamav",
      "event",
      "migrate",
      "web",
      "worker",
      "ws",
    ]);
    assert.ok(Object.values(map).every((tag) => tag === sha));
  });

  it("skips components without a DOCR image", () => {
    const mixed = {
      services: [
        { name: "web", image: image("web") },
        { name: "static", source: "git" },
        { name: "proxy", image: { registry_type: "DOCKER_HUB", repository: "nginx", tag: "1" } },
      ],
    };
    assert.deepEqual(buildProdTagMap(mixed, sha), { web: sha });
  });

  it("fails when the spec has no image components", () => {
    assert.throws(() => buildProdTagMap({ services: [{ name: "x" }] }, sha), /no DOCR image/);
    assert.throws(() => buildProdTagMap(undefined, sha), /no DOCR image/);
  });

  it("fails on a sha that is not 40 hex characters", () => {
    for (const bad of ["", "abc", "A".repeat(40), "g".repeat(40), `${sha}0`]) {
      assert.throws(() => buildProdTagMap(spec, bad), /40-char/);
    }
  });
});

describe("listRegistryImageComponents", () => {
  it("returns name and repository", () => {
    assert.deepEqual(
      listRegistryImageComponents({ jobs: [{ name: "migrate", image: image("migrate") }] }),
      [{ name: "migrate", repository: "lax-prod-migrate" }],
    );
  });
});
