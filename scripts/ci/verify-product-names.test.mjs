import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PRODUCT_NAME_EXCEPTIONS,
  PRODUCT_NAME_ROOTS,
  findProductNameViolations,
  isProductNamePath,
  lintProductNames,
} from "./verify-client-copy.mjs";

const refused = (source, file = "page.tsx") =>
  findProductNameViolations(source, file).map((hit) => hit.text);

describe("product names: refused forms", () => {
  it("refuses capitalised names in JSX text and string literals", () => {
    assert.deepEqual(refused("export const A = () => <p>Sign in to LAX Bid</p>;"), ["LAX Bid"]);
    assert.deepEqual(refused('const a = "Your LAX Shop refund";', "copy.ts"), ["LAX Shop"]);
  });

  it("refuses 'Lax bid' and 'LAX bid' as well as 'LAX Bid'", () => {
    assert.deepEqual(refused('const a = "Lax bid sends you an email";', "copy.ts"), ["Lax bid"]);
    assert.deepEqual(refused('const a = "Sold on LAX bid";', "copy.ts"), ["LAX bid"]);
    assert.deepEqual(refused('const a = "lax Bid";', "copy.ts"), ["lax Bid"]);
  });

  it("refuses every product name, including account, admin and auctions", () => {
    assert.deepEqual(
      refused('const a = "LAX Account, LAX Art, LAX Auctions, LAX Admin";', "c.ts"),
      ["LAX Account", "LAX Art", "LAX Auctions", "LAX Admin"],
    );
  });

  it("refuses a domain-style name used as a product name in text", () => {
    assert.deepEqual(refused('const a = "Visit lax.bid today";', "copy.ts"), ["lax.bid"]);
    assert.deepEqual(refused('const a = "Welcome to lax.art.";', "copy.ts"), ["lax.art"]);
    assert.deepEqual(refused("export const A = () => <span>lax.bid</span>;"), ["lax.bid"]);
    assert.deepEqual(refused('const a = "Your LAX.bid account";', "copy.ts"), ["LAX.bid"]);
  });

  it("refuses a name inside a template literal's fixed text", () => {
    assert.deepEqual(refused("const a = `Browse ${title} on lax.bid`;", "copy.ts"), ["lax.bid"]);
  });

  it("refuses the retired 'LAX Art' that check-legal-names used to refuse", () => {
    assert.deepEqual(refused('const a = "Visit LAX Art today";', "copy.ts"), ["LAX Art"]);
  });

  it("does not take the registered company name for a product", () => {
    assert.deepEqual(refused('const a = "LAX Art Exchange";', "copy.ts"), []);
    assert.deepEqual(refused('const a = "London Art Exchange Ltd";', "copy.ts"), []);
  });
});

describe("product names: allowed forms", () => {
  it("allows the lower-case names", () => {
    assert.deepEqual(
      refused(
        'const a = "lax bid, lax shop, lax art, lax account, lax admin, lax auctions";',
        "c.ts",
      ),
      [],
    );
  });

  it("allows URLs, email addresses, hosts and paths", () => {
    assert.deepEqual(refused('const a = "https://shop.lax.art/basket";', "copy.ts"), []);
    assert.deepEqual(refused('const a = "Write to support@lax.bid for help";', "copy.ts"), []);
    assert.deepEqual(refused('const a = "Sold on auctions.lax.bid and the-saleroom";', "c.ts"), []);
    assert.deepEqual(refused('const a = "Published at lax.art/artworks/";', "copy.ts"), []);
    assert.deepEqual(refused('const hosts = new Set(["lax.bid", "www.lax.bid"]);', "c.ts"), []);
    assert.deepEqual(refused("const key = `lax.bid.workspace.recent-search.${id}`;", "c.ts"), []);
  });

  it("allows an address in href, src, action and placeholder", () => {
    assert.deepEqual(refused('export const A = () => <a href="lax.bid/lots">Lots</a>;'), []);
    assert.deepEqual(refused('export const A = () => <img src="LAX Bid.png" alt="" />;'), []);
    assert.deepEqual(refused('export const A = () => <form action="lax.art/search" />;'), []);
    assert.deepEqual(
      refused('export const A = () => <input placeholder="lax.art/artworks/" />;'),
      [],
    );
  });

  it("still reads the text and alt of an element with an address attribute", () => {
    assert.deepEqual(
      refused('export const A = () => <a href="lax.bid/lots">Lots on lax.bid</a>;'),
      ["lax.bid"],
    );
    assert.deepEqual(refused('export const A = () => <img alt="LAX Bid logo" />;'), ["LAX Bid"]);
  });

  it("skips imports, keys, types, comments and console calls", () => {
    assert.deepEqual(refused('import x from "LAX Bid/thing";'), []);
    assert.deepEqual(refused('const a = { "LAX Bid": 1 };', "c.ts"), []);
    assert.deepEqual(refused('type A = "LAX Bid" | "LAX Shop";', "c.ts"), []);
    assert.deepEqual(refused("// Sign in to LAX Bid\nconst a = 1; /* LAX Shop */", "c.ts"), []);
    assert.deepEqual(refused('console.warn("LAX Bid failed");', "c.ts"), []);
  });
});

describe("product names: exceptions and roots", () => {
  const source = 'export const NOTE = "Sold in LAX Bid (ATG)";';

  it("allows a string listed in the exceptions table and refuses it elsewhere", () => {
    const exceptions = [
      { path: "apps/web/src/y.ts", string: "Sold in LAX Bid (ATG)", reason: "Zoho value" },
    ];
    assert.equal(
      lintProductNames([["apps/web/src/x.ts", source]], exceptions).violations.length,
      1,
    );
    const listed = lintProductNames([["apps/web/src/y.ts", source]], exceptions);
    assert.equal(listed.violations.length, 0);
    assert.equal(listed.stale.length, 0);
  });

  it("allows a named product wherever it is written, case-sensitively", () => {
    const exceptions = [{ name: "LAX Auctions", reason: "named product" }];
    const files = [
      ["apps/web/src/a.ts", 'export const A = "Sign in to LAX Auctions";'],
      ["apps/web/src/b.ts", 'export const B = "Sign in to Lax Auctions";'],
    ];
    const result = lintProductNames(files, exceptions);
    assert.deepEqual(
      result.violations.map((v) => v.path),
      ["apps/web/src/b.ts"],
    );
  });

  it("reports an exception that no longer matches anything", () => {
    const exceptions = [{ path: "apps/web/src/x.ts", string: "gone", reason: "old" }];
    const result = lintProductNames(
      [["apps/web/src/x.ts", 'export const A = "lax bid";']],
      exceptions,
    );
    assert.equal(result.stale.length, 1);
  });

  it("gives every exception a reason", () => {
    for (const entry of PRODUCT_NAME_EXCEPTIONS)
      assert.ok(entry.reason?.trim(), entry.path ?? entry.name);
    assert.ok(PRODUCT_NAME_EXCEPTIONS.some((entry) => entry.name === "LAX Shop Admin"));
  });

  it("reads the legal-name roots and hosted sign-in, and skips tests", () => {
    assert.ok(PRODUCT_NAME_ROOTS.includes("apps/web/src"));
    assert.ok(PRODUCT_NAME_ROOTS.includes("packages/auth/src/hosted-auth"));
    assert.equal(isProductNamePath("packages/auth/src/hosted-auth/copy.ts"), true);
    assert.equal(isProductNamePath("apps/web/src/footer.tsx"), true);
    assert.equal(isProductNamePath("apps/web/src/footer.test.tsx"), false);
    assert.equal(isProductNamePath("apps/web/src/lib/__tests__/a.ts"), false);
    assert.equal(isProductNamePath("docs/design/product-names.md"), false);
  });
});
