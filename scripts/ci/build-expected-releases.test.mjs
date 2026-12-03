import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildExpectedReleases, buildReadinessUrls } from "./build-expected-releases.mjs";

describe("buildExpectedReleases", () => {
  const sha = "a".repeat(40);
  const old = "b".repeat(40);

  it("builds readiness URLs only for components pinned to target sha", () => {
    const sha = "a".repeat(40);
    const urls = buildReadinessUrls({
      targetSha: sha,
      tagMap: { api: sha, web: "b".repeat(40) },
    });
    assert.deepEqual(urls, ["https://test-api.lax.bid/health/ready"]);
  });

  it("expects release only for components pinned to target sha", () => {
    const expected = buildExpectedReleases({
      targetSha: sha,
      tagMap: { api: sha, web: old },
    });
    assert.equal(expected["https://test-api.lax.bid/health/ready"], sha);
    assert.equal(expected["https://test.lax.bid/api/health/ready"], undefined);
  });

  it("expects the account release on its readiness route only when account is pinned", () => {
    const pinned = buildExpectedReleases({ targetSha: sha, tagMap: { account: sha } });
    assert.deepEqual(pinned, { "https://test-account.lax.bid/health/ready": sha });
    const unpinned = buildReadinessUrls({ targetSha: sha, tagMap: { account: old } });
    assert.deepEqual(unpinned, []);
  });

  it("includes shop readiness when only shop-api is pinned", () => {
    const urls = buildReadinessUrls({
      targetSha: sha,
      tagMap: { "shop-api": sha, shop: old },
    });
    assert.ok(urls.includes("https://test-shop.lax.bid/health/ready"));
  });
});

describe("prod environment", () => {
  const sha = "a".repeat(40);
  const old = "b".repeat(40);
  const environment = "prod";
  const allPinned = Object.fromEntries(
    ["account", "api", "auth", "clamav", "event", "web", "ws", "worker", "migrate"].map((name) => [
      name,
      sha,
    ]),
  );

  it("checks api, web, auth and account on the prod hosts when all are pinned", () => {
    const urls = buildReadinessUrls({ targetSha: sha, tagMap: allPinned, environment });
    assert.deepEqual(urls.sort(), [
      "https://account.lax.bid/health/ready",
      "https://api.lax.bid/health/ready",
      "https://auth.lax.bid/health/ready",
      "https://lax.bid/api/health/ready",
    ]);
  });

  it("expects the target release on every checked prod URL", () => {
    const expected = buildExpectedReleases({ targetSha: sha, tagMap: allPinned, environment });
    assert.equal(Object.keys(expected).length, 4);
    for (const release of Object.values(expected)) assert.equal(release, sha);
  });

  it("skips components not pinned to the target sha", () => {
    const urls = buildReadinessUrls({
      targetSha: sha,
      tagMap: { ...allPinned, web: old },
      environment,
    });
    assert.ok(!urls.includes("https://lax.bid/api/health/ready"));
    assert.equal(urls.length, 3);
  });

  it("never adds test hosts or shop URLs in prod", () => {
    const urls = buildReadinessUrls({
      targetSha: sha,
      tagMap: { ...allPinned, shop: sha, "shop-admin": sha, art: sha },
      environment,
    });
    assert.ok(urls.every((url) => !url.includes("test")));
    assert.ok(urls.every((url) => !url.includes("shop")));
  });

  it("does not check ws, whose health route does not report a release", () => {
    const urls = buildReadinessUrls({ targetSha: sha, tagMap: { ws: sha }, environment });
    assert.deepEqual(urls, []);
  });

  it("rejects an unknown environment", () => {
    assert.throws(() => buildReadinessUrls({ targetSha: sha, tagMap: {}, environment: "x" }));
  });
});
