import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(fileURLToPath(new URL(".", import.meta.url)), "../..");
const accountSrc = join(root, "apps/account/src");

// Account's teal (PRODUCT_ACCENTS.account and its dark-surface value in @auction/branding).
const ACCOUNT_ACCENT = /#0f766e\b|#2dd4bf\b/i;

function walk(dir, acc = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, acc);
    else if (/\.(css|tsx|ts)$/.test(entry.name)) acc.push(full);
  }
  return acc;
}

function rel(full) {
  return full.slice(root.length + 1);
}

describe("Account theme contract", () => {
  it("never uses LAX Bid's navy accent (LAX colour rule in docs/DESIGN_SYSTEM.md)", () => {
    const BID_ACCENT = /brand-midnight|#0[89]1f5b\b|#a5b7e9\b/i;
    // The one exception: the token that sets Bid's own name in Bid's colour (ProductName).
    const BID_NAME_TOKEN = /^\s*--color-product-bid:\s*var\(--brand-midnight(?:-on-dark)?\);\s*$/;
    for (const file of walk(accountSrc)) {
      const text = readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => !(file.endsWith("app/globals.css") && BID_NAME_TOKEN.test(line)))
        .join("\n");
      const match = text.match(BID_ACCENT);
      assert.equal(
        match,
        null,
        `${rel(file)} uses Bid's accent (${match?.[0]}); use neutral tokens.`,
      );
    }
  });
});

describe("Product names in Account", () => {
  it("maps Bid's navy only to the product-name token, light and dark", () => {
    const css = readFileSync(join(accountSrc, "app/globals.css"), "utf8");
    const uses = css.split("\n").filter((line) => /brand-midnight/.test(line));
    assert.deepEqual(
      uses.map((line) => line.trim()),
      [
        "--color-product-bid: var(--brand-midnight);",
        "--color-product-bid: var(--brand-midnight-on-dark);",
      ],
    );
  });

  it("uses the Bid name colour only through the ProductName component", () => {
    for (const file of walk(accountSrc)) {
      if (/components\/product-name\.tsx$|app\/globals\.css$|\.test\.tsx?$/.test(file)) continue;
      assert.doesNotMatch(
        readFileSync(file, "utf8"),
        /product-bid/,
        `${rel(file)} sets Bid's colour directly; name the product with ProductName instead.`,
      );
    }
  });
});

describe("Account's shared palette (TCM-4, TCM-5)", () => {
  it("aliases ink, muted text and the status colours to the LAX system", () => {
    const css = readFileSync(join(accountSrc, "app/globals.css"), "utf8");
    const declared = (name) =>
      [...css.matchAll(new RegExp(`^\\s*${name}:\\s*([^;]+);`, "gm"))].map((m) => m[1].trim());
    assert.deepEqual(declared("--color-on-surface"), ["var(--lax-fg)"]);
    assert.deepEqual(declared("--color-on-surface-variant"), ["var(--lax-muted)"]);
    assert.deepEqual(declared("--color-success"), ["var(--lax-success-fg)"]);
    // Light: the danger colour. Dark: the danger text tone, which reads on the dark error container.
    assert.deepEqual(declared("--color-error"), ["var(--lax-danger)", "var(--lax-danger-fg)"]);
  });

  it("keeps the lockup on the brand's light cream in dark, whatever the text ink", () => {
    const css = readFileSync(join(accountSrc, "app/globals.css"), "utf8");
    const logoInk = [...css.matchAll(/^\s*--color-logo-ink:\s*([^;]+);/gm)].map((m) => m[1].trim());
    assert.deepEqual(logoInk, ["var(--color-on-surface)", "var(--brand-light-cream)"]);
    for (const file of walk(accountSrc)) {
      if (/\.test\.tsx?$/.test(file)) continue;
      for (const tag of readFileSync(file, "utf8").match(/<LaxLockup\b[^>]*>/g) ?? []) {
        assert.match(tag, /text-logo-ink/, `${rel(file)}: ${tag} must take the logo ink`);
      }
    }
  });
});

describe("Account accent exclusivity", () => {
  it("keeps Account's teal out of Bid, Shop and Art (LAX colour rule in docs/DESIGN_SYSTEM.md)", () => {
    for (const app of ["web", "shop", "art"]) {
      for (const file of walk(join(root, "apps", app, "src"))) {
        const match = readFileSync(file, "utf8").match(ACCOUNT_ACCENT);
        assert.equal(
          match,
          null,
          `${rel(file)} uses Account's accent (${match?.[0]}); each product owns its own accent.`,
        );
      }
    }
  });

  it("never lets teal mark a success state in Account", () => {
    const css = readFileSync(join(accountSrc, "app/globals.css"), "utf8");
    for (const line of css.split("\n")) {
      if (/--color-(?:on-)?success/.test(line)) {
        assert.doesNotMatch(
          line,
          /#0f766e|#2dd4bf|product-accent/i,
          `Success tokens must stay green: ${line.trim()}`,
        );
      }
    }
  });
});

describe("Hosted sign-in theme contract", () => {
  const hostedAuthSrc = join(root, "packages/auth/src/hosted-auth");

  function hostedSources(dir = hostedAuthSrc, acc = []) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) hostedSources(full, acc);
      else if (/\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name)) acc.push(full);
    }
    return acc;
  }

  it("never uses LAX Bid's navy in hosted pages, except to name Bid", () => {
    const BID_ACCENT = /midnight|#0[89]1f5b\b|#202759\b|#a5b7e9\b/i;
    // The one exception: the tokens that set Bid's own name in the one-account note.
    const BID_NAME_TOKEN = /^\s*productBid(?:OnDark)?: "#[0-9a-f]{6}",\s*$/i;
    for (const file of hostedSources()) {
      const text = readFileSync(file, "utf8")
        .split("\n")
        .filter((line) => !(file.endsWith("tokens.ts") && BID_NAME_TOKEN.test(line)))
        .join("\n");
      const match = text.match(BID_ACCENT);
      assert.equal(match, null, `${rel(file)} uses Bid's accent (${match?.[0]}).`);
    }
  });

  it("points the hosted link and focus-ring tokens at the kit focus colour", () => {
    const css = readFileSync(join(hostedAuthSrc, "styles.ts"), "utf8");
    assert.match(css, /--color-ring: \$\{t\.text\}/);
    assert.match(css, /--color-ring: \$\{t\.darkText\}/);
    assert.match(css, /--color-link: \$\{t\.ink\}/);
  });

  it("does not load fonts from third parties", () => {
    for (const file of hostedSources()) {
      assert.doesNotMatch(
        readFileSync(file, "utf8"),
        /fonts\.(googleapis|gstatic)\.com/,
        rel(file),
      );
    }
  });
});
