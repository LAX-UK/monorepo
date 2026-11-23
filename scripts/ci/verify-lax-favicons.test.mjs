import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFileSync(join(root, path));
const text = (path) => readFileSync(join(root, path), "utf8");

/** Asset names `laxFaviconMetadataIcons` links to, read from the branding source of truth. */
function brandingAssetNames() {
  const source = text("packages/branding/src/favicons.ts");
  const list = source.match(/LAX_FAVICON_ASSET_NAMES = \[([\s\S]*?)\]/)?.[1] ?? "";
  return [...list.matchAll(/"([^"]+)"/g)].map((match) => match[1]);
}

/** Every `/favicons/…` path a head link, manifest or HTML page points at. */
function referencedFaviconFiles(path) {
  return [...text(path).matchAll(/\/favicons\/([\w.-]+)/g)].map((match) => match[1]);
}

// Next apps that link the shared LAX set through `laxFaviconMetadataIcons()`.
const BRANDING_APPS = ["shop", "shop-admin", "art", "account"];

describe("LAX favicons", () => {
  const names = brandingAssetNames();

  it("reads the branding asset list", () => {
    assert.ok(names.includes("favicon.ico"));
    assert.ok(names.includes("favicon-32x32.png"));
  });

  for (const app of BRANDING_APPS) {
    describe(app, () => {
      it("links the shared branding set in the root layout", () => {
        assert.match(text(`apps/${app}/src/app/layout.tsx`), /icons: laxFaviconMetadataIcons\(\)/);
      });

      it("ships every linked file unchanged from packages/branding", () => {
        for (const name of names) {
          const shipped = `apps/${app}/public/favicons/${name}`;
          assert.ok(existsSync(join(root, shipped)), `${shipped} is missing`);
          assert.deepEqual(read(shipped), read(`packages/branding/public/favicons/${name}`));
        }
      });

      it("answers /favicon.ico with the branding favicon.ico", () => {
        assert.deepEqual(
          read(`apps/${app}/public/favicon.ico`),
          read("packages/branding/public/favicons/favicon.ico"),
        );
      });

      it("copies public/ into the standalone image", () => {
        assert.match(
          text(`apps/${app}/Dockerfile`),
          new RegExp(`COPY --from=builder [^\\n]*/app/apps/${app}/public \\./apps/${app}/public`),
        );
      });
    });
  }

  it("keeps hosted auth on the same bytes", () => {
    for (const name of names) {
      assert.deepEqual(
        read(`packages/auth/src/hosted-auth/assets/favicons/${name}`),
        read(`packages/branding/public/favicons/${name}`),
      );
    }
  });

  // Bid and the event pages still carry their own icon set (IDS-29 tracks unifying it);
  // /favicon.ico must match the icon their head links already declare.
  for (const [app, sources] of [
    ["web", ["apps/web/src/app/layout.tsx", "apps/web/src/app/manifest.ts"]],
    ["event", ["apps/event/index.html", "apps/event/public/favicons/site.webmanifest"]],
  ]) {
    it(`${app} ships every linked favicon and serves the same favicon.ico at the root`, () => {
      for (const source of sources) {
        for (const name of referencedFaviconFiles(source)) {
          const shipped = `apps/${app}/public/favicons/${name}`;
          assert.ok(existsSync(join(root, shipped)), `${source} links missing ${shipped}`);
        }
      }
      assert.deepEqual(
        read(`apps/${app}/public/favicon.ico`),
        read(`apps/${app}/public/favicons/favicon.ico`),
      );
    });
  }
});
