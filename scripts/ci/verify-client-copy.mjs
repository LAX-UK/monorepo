#!/usr/bin/env node
/**
 * Client copy lint: system terms never reach a page a client reads.
 *
 * Scans the user-visible strings (JSX text, string and template literals) of the Bid client
 * workspace for words that name our vendors or internal processes ("Stripe", "KYB", "primary
 * admin") and for US spellings. Imports, type positions, object keys, identifiers, comments,
 * console calls and test files are ignored, so code may keep naming the systems it talks to.
 *
 * A string that must keep a term (a legal notice, a vendor name the law requires) goes in
 * CLIENT_COPY_EXCEPTIONS with the reason it was allowed.
 *
 * The same scanner also runs the product-name rule (see PRODUCT_NAME_ROOTS below): a LAX product
 * is written "lax bid", "lax shop", "lax art" or "lax account" in text, always in lower case and
 * never as a domain. A string that must keep another form goes in PRODUCT_NAME_EXCEPTIONS.
 *
 * Deliberate deviations from the PN8 text, both to avoid flagging non-copy: the domain pattern's
 * lookahead also accepts `|\.\w`, so a longer host such as "lax.bid.example" is not read as the
 * product domain "lax.bid"; and BARE_HOST skips a string that is only a host name (configuration,
 * not copy). Logger calls (`log.*`, `logger.*`) are skipped like `console.*`, since log text feeds
 * alert searches (PN10).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { LEGAL_NAME_ROOTS } from "../check-legal-names.mjs";

const repoRoot = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");

/** Folders whose strings a client reads, relative to the repository root. */
export const CLIENT_COPY_ROOTS = [
  "apps/web/src/app/(client)",
  "apps/web/src/components/legal-entity",
  "apps/web/src/components/organisations",
  "apps/web/src/components/dashboard",
  "apps/web/src/components/connect",
  "apps/web/src/components/pay",
  "apps/web/src/lib/pay",
  "apps/web/src/lib/checkout",
  "apps/web/src/lib/presenters",
  "apps/web/src/lib/connect",
];

/** Each forbidden term, with what to say instead. Matched case-insensitively on word boundaries. */
export const FORBIDDEN_CLIENT_TERMS = [
  { term: "KYB", pattern: /\bKYB\b/i, instead: "organisation documents" },
  { term: "KYC", pattern: /\bKYC\b/i, instead: "identity check" },
  { term: "Stripe", pattern: /\bStripe\b/i, instead: "payouts, payout account" },
  { term: "Connect pending", pattern: /\bConnect pending\b/i, instead: "Payouts not set up" },
  { term: "Veriff", pattern: /\bVeriff\b/i, instead: "identity check" },
  { term: "finance review", pattern: /\bfinance review\b/i, instead: "our team checks" },
  { term: "primary admin", pattern: /\bprimary admin\b/i, instead: "owner, Transfer ownership" },
  { term: "2FA", pattern: /\b2FA\b/i, instead: "two-step verification" },
  { term: "Xero", pattern: /\bXero\b/i, instead: "invoice" },
  { term: "favor", pattern: /\bfavor(?:s|ed|ing|ite|ites)?\b/i, instead: "favour (British)" },
  // The workspace menu's names: the page is "Organisation", and the team has its own Team page.
  {
    term: "Organisation settings",
    pattern: /\bOrganisation settings\b/,
    instead: "Organisation (the team is on Team)",
  },
  // Internal process words: clients send works to sell and set a maximum bid.
  { term: "submission", pattern: /\bsubmissions?\b/i, instead: "consignment or work" },
  { term: "voided", pattern: /\bvoided\b/i, instead: "cancelled" },
  {
    term: "Marketing site",
    pattern: /\bmarketing site\b/i,
    instead: "LAX Bid, or the page's name",
  },
  {
    term: "auto-bid",
    pattern: /\bauto[- ]?bid(?:s|der|ders|ding)?\b/i,
    instead: "maximum bid",
  },
  // "Pending" alone says nothing about who is waiting for what; as part of a phrase it may stay.
  {
    term: "pending",
    pattern: /^pending[.:…]?$/i,
    instead: "Waiting for approval, Waiting for an answer",
  },
];

/**
 * Reviewed exceptions: one per file and term, each with the reason it is allowed. Remove an
 * entry as soon as its file no longer needs it; a stale entry fails the lint.
 */
export const CLIENT_COPY_EXCEPTIONS = [
  {
    path: "apps/web/src/lib/presenters/status/compliance.ts",
    term: "Connect pending",
    reason: "Staff status labels for Bid admin; client pages use the organisation label map.",
  },
  {
    path: "apps/web/src/lib/presenters/status/catalog.ts",
    term: "voided",
    reason:
      "Staff lot status labels for Bid admin's lot lists; the public sale board says Withdrawn.",
  },
  {
    path: "apps/web/src/lib/presenters/status/lot-dot-status.ts",
    term: "voided",
    reason: "Staff lot list context only; the sale-board context a client sees says Withdrawn.",
  },
  {
    path: "apps/web/src/lib/presenters/status/finance.ts",
    term: "pending",
    reason: "Staff payment labels; buyers see getPaymentStatusView, which says Awaiting payment.",
  },
  {
    path: "apps/web/src/lib/presenters/status/people.ts",
    term: "pending",
    reason: "Staff invitation and registration labels for the admin status registry.",
  },
];

const TEST_FILE = /\.(?:test|spec|stories)\.[cm]?[jt]sx?$/;
const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const SKIP_DIRS = new Set(["node_modules", "__tests__", "__mocks__", "dist", ".next"]);

/** A string with no spaces made only of code characters: a key, path, class or token. */
const CODE_TOKEN = /^[\w$./:@#?=&%+-]*$/;

function isCodeToken(text) {
  if (!CODE_TOKEN.test(text)) return false;
  // A single capitalised word ("Stripe") is copy; lowercase or punctuated words are code.
  return text === text.toLowerCase() || /[./:_@#?=&%-]/.test(text);
}

/**
 * Whether a call is `console.*(…)` or a logger call (`log.warn(…)`, `input.log.warn(…)`,
 * `logger.info(…)`), whose strings go to logs and alerting searches, never to the page.
 */
function isConsoleCall(node) {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return false;
  const target = node.expression.expression;
  const name = ts.isIdentifier(target)
    ? target.text
    : ts.isPropertyAccessExpression(target)
      ? target.name.text
      : "";
  return name === "console" || name === "log" || name === "logger";
}

/** Whether a literal sits where its text is code, not copy. */
function isNonCopyPosition(node) {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent)) return true;
  if (ts.isExternalModuleReference(parent) || ts.isImportTypeNode(parent)) return true;
  if (ts.isLiteralTypeNode(parent)) return true;
  if (
    (ts.isPropertyAssignment(parent) ||
      ts.isPropertySignature(parent) ||
      ts.isPropertyDeclaration(parent) ||
      ts.isMethodDeclaration(parent) ||
      ts.isEnumMember(parent)) &&
    parent.name === node
  ) {
    return true;
  }
  if (ts.isElementAccessExpression(parent) && parent.argumentExpression === node) return true;
  // `require("…")` and `import("…")` name modules.
  if (ts.isCallExpression(parent)) {
    const callee = parent.expression;
    if (callee.kind === ts.SyntaxKind.ImportKeyword) return true;
    if (ts.isIdentifier(callee) && callee.text === "require") return true;
  }
  return false;
}

function insideConsoleCall(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (isConsoleCall(current)) return true;
  }
  return false;
}

/** The visible text pieces of a source file, with their line numbers. */
export function collectCopyStrings(sourceText, fileName = "file.tsx") {
  const kind = /\.[cm]?tsx$|\.jsx$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, kind);
  const pieces = [];
  const push = (node, parts) => {
    const trimmed = parts.join(" … ").replace(/\s+/g, " ").trim();
    if (!trimmed || isCodeToken(parts.join("").trim())) return;
    if (isNonCopyPosition(node) || insideConsoleCall(node)) return;
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    pieces.push({ line: line + 1, text: trimmed });
  };
  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      push(node, [node.text]);
    } else if (ts.isTemplateExpression(node)) {
      // Interpolations are code; the fixed parts around them are copy.
      push(node, [node.head.text, ...node.templateSpans.map((span) => span.literal.text)]);
    } else if (ts.isJsxText(node)) {
      push(node, [node.text]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return pieces;
}

/** Every forbidden term in a file's visible strings. */
export function findForbiddenCopy(sourceText, fileName = "file.tsx") {
  const matches = [];
  for (const piece of collectCopyStrings(sourceText, fileName)) {
    for (const { term, pattern, instead } of FORBIDDEN_CLIENT_TERMS) {
      if (pattern.test(piece.text))
        matches.push({ term, instead, line: piece.line, text: piece.text });
    }
  }
  return matches;
}

/** Whether a repository path is client copy the lint reads. */
export function isClientCopyPath(path) {
  if (!SOURCE_FILE.test(path) || TEST_FILE.test(path) || path.endsWith(".d.ts")) return false;
  if (path.split("/").some((segment) => SKIP_DIRS.has(segment))) return false;
  return CLIENT_COPY_ROOTS.some((root) => path.startsWith(`${root}/`));
}

function listFiles(dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

/**
 * Lints `files` ([path, text] pairs, paths relative to the repository root). Returns the
 * violations and the exceptions that no longer match anything.
 */
export function lintClientCopy(files, exceptions = CLIENT_COPY_EXCEPTIONS) {
  const allowed = new Map(exceptions.map((entry) => [`${entry.path}\0${entry.term}`, entry]));
  const used = new Set();
  const violations = [];
  for (const [path, text] of files) {
    if (!isClientCopyPath(path)) continue;
    for (const match of findForbiddenCopy(text, path)) {
      const key = `${path}\0${match.term}`;
      if (allowed.has(key)) {
        used.add(key);
        continue;
      }
      violations.push({ path, ...match });
    }
  }
  const stale = exceptions.filter((entry) => !used.has(`${entry.path}\0${entry.term}`));
  return { violations, stale };
}

function repositoryFiles() {
  return CLIENT_COPY_ROOTS.flatMap((root) => listFiles(join(repoRoot, root))).map((full) => {
    const path = relative(repoRoot, full).split(sep).join("/");
    return [path, readFileSync(full, "utf8")];
  });
}

/** Folders whose strings may name a product: every app and package that renders copy. */
export const PRODUCT_NAME_ROOTS = [...LEGAL_NAME_ROOTS, "packages/auth/src/hosted-auth"];

/**
 * A domain-style product name that is not part of an address. The look-around lets URLs, hosts,
 * email addresses and paths through ("https://shop.lax.art/x", "support@lax.bid", "a.lax.bid").
 */
export const DOMAIN_STYLE_PRODUCT_NAME =
  /(?<![\w@./-])(shop\.|account\.)?lax\.(bid|art)(?![\w/-]|\.\w)/gi;
/**
 * A product name in any casing; it must equal its lower-case form. "LAX Art Exchange" is the
 * company, and "LAX Shop Admin" is one named product (see PRODUCT_NAME_EXCEPTIONS).
 */
export const PRODUCT_NAME =
  /\blax (bid|shop(?: admin)?|art|account|admin|auctions)\b(?! exchange)/gi;
/** A whole string that is only a host name: configuration, not copy ("lax.bid", "shop.lax.art"). */
const BARE_HOST = /^(?:(?:www|shop|account|auctions)\.)?lax\.(?:bid|art)$/i;

/** JSX attributes whose value is an address or a hint, never a product name. */
const ADDRESS_ATTRIBUTES = new Set(["href", "src", "action", "placeholder"]);

function parsesAsUrl(text) {
  const value = text.trim();
  if (/\s/.test(value) || !/^[a-z][a-z0-9+.-]*:/i.test(value)) return false;
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reviewed product-name exceptions, each with the reason it is allowed. An entry is either
 * `{ name, reason }`, a named product that stays as written wherever it appears, or
 * `{ path, string, reason }`, one whole string in one file. A stale `path` entry fails the lint.
 * Stored values, enum keys, Zoho field names, reference codes and event names are never changed
 * to satisfy the guard.
 */
export const PRODUCT_NAME_EXCEPTIONS = [
  {
    name: "LAX Admin",
    reason: "Named product kept as written until the owner decides the staff tool's name (Q2).",
  },
  {
    name: "LAX Auctions",
    reason: "Named product: the white-label auction site keeps its name (Q2); staff recognise it.",
  },
  {
    name: "LAX Shop Admin",
    reason: "Named product: the shop admin keeps its name (Q2).",
  },
  {
    name: "Bid admin",
    reason:
      "Named product: not matched by the rule (the name does not start with lax); listed so the staff name is on record.",
  },
  {
    name: "London Auction Xchange LTD",
    reason: "Registered company name, exactly as registered.",
  },
  {
    name: "London Art Exchange Ltd",
    reason: "Registered company name, exactly as registered.",
  },
  {
    path: "apps/shop-api/src/infrastructure/ensure-lax-party.ts",
    string: "Failed to create LAX shop party",
    reason: "Thrown-error text that alert searches match (PN10); left as written.",
  },
  {
    path: "apps/worker/src/integrations/zoho/catalogue/catalogue-sync-metrics.ts",
    string:
      "Zoho catalogue records refused by LAX Shop in the newest live pass because PRINT_CATALOGUE_MASTER is still lax",
    reason: "Metric help text that dashboards and alert rules reference (PN10); left as written.",
  },
  {
    path: "apps/api/src/services/inventory/lot-catalogue.service.ts",
    string: "This artwork has no lot in LAX Bid.",
    reason:
      "Refusal text that the worker writes to the Zoho LAX_Sync_Issue field; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/api/src/services/inventory/lot-catalogue.service.ts",
    string:
      "This lot is no longer a draft in a sale that has not started, so it is not changed from Zoho. Edit it in LAX Bid if it should change.",
    reason:
      "Refusal text that the worker writes to the Zoho LAX_Sync_Issue field; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/event/src/rsvp-calendar.ts",
    string: "PRODID:-//LAX Bid//Opening Event//EN",
    reason: "iCalendar PRODID is a protocol identifier, not copy.",
  },
  {
    path: "apps/shop-api/src/infrastructure/drizzle-catalogue-copy.ts",
    string: "There is no lax.art listing for this artwork.",
    reason:
      "Refusal text that the worker writes to the Zoho LAX_Sync_Issue field; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/shop-api/src/infrastructure/drizzle-catalogue-copy.ts",
    string: "This listing is live on lax.art, so it is not changed from Zoho automatically.",
    reason:
      "Refusal text that the worker writes to the Zoho LAX_Sync_Issue field; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/shop-api/src/infrastructure/stripe-shop-checkout.gateway.ts",
    string: "LAX SHOP",
    reason: "Card statement descriptor: upper case by card-network convention, not product copy.",
  },
  {
    path: "apps/shop-api/src/infrastructure/stripe-shop-express-checkout.gateway.ts",
    string: "LAX SHOP",
    reason: "Card statement descriptor: upper case by card-network convention, not product copy.",
  },
  {
    path: "apps/shop-api/src/routes/internal/inventory-zoho-print-catalogue.routes.ts",
    string: "Applying Zoho's print catalogue to LAX Shop is not set up.",
    reason:
      "Refusal text that the worker writes to the Zoho LAX_Sync_Issue field; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/shop-api/src/routes/internal/inventory-zoho-print-catalogue.routes.ts",
    string:
      "LAX Shop still masters the print catalogue (PRINT_CATALOGUE_MASTER=lax), so it does not take Zoho's values.",
    reason:
      "Refusal text that the worker writes to the Zoho LAX_Sync_Issue field; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/web/src/components/admin/kit/sheet-where-it-is.tsx",
    string: "Draft on lax.art",
    reason:
      "Specimen of the LAX_Listing picklist labels written to Zoho; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/web/src/components/admin/kit/sheet-where-it-is.tsx",
    string: "On lax.art",
    reason:
      "Specimen of the LAX_Listing picklist labels written to Zoho; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/web/src/components/admin/kit/sheet-where-it-is.tsx",
    string: "Draft lot in LAX Bid",
    reason:
      "Specimen of the LAX_Listing picklist labels written to Zoho; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/web/src/components/admin/kit/sheet-where-it-is.tsx",
    string: "In a LAX Bid sale",
    reason:
      "Specimen of the LAX_Listing picklist labels written to Zoho; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/web/src/components/sections/saleroom/sale-visit-actions.tsx",
    string: "PRODID:-//LAX Bid//Lot//EN",
    reason: "iCalendar PRODID is a protocol identifier, not copy.",
  },
  {
    path: "apps/worker/src/integrations/crm/crm-event-mappers.ts",
    string: "LAX Bid",
    reason:
      "Purchase product value matched against Zoho deal products; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/crm/crm-event-mappers.ts",
    string: "LAX Shop",
    reason:
      "Purchase product value matched against Zoho deal products; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/crm/crm-field-constants.ts",
    string: "LAX Account sign-up",
    reason:
      "Zoho lead source picklist values; they wait for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/crm/crm-field-constants.ts",
    string: "LAX Bid enquiry",
    reason:
      "Zoho lead source picklist values; they wait for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/crm/crm-field-constants.ts",
    string: "LAX Bid private sale enquiry",
    reason:
      "Zoho lead source picklist values; they wait for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/crm/crm-field-constants.ts",
    string: "LAX Shop guest",
    reason:
      "Zoho lead source picklist values; they wait for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/crm/crm-field-constants.ts",
    string: "LAX Shop enquiry",
    reason:
      "Zoho lead source picklist values; they wait for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/crm/crm-held-deal.ts",
    string: "LAX Bid",
    reason:
      "Purchase product value matched against Zoho deal products; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/crm/crm-held-deal.ts",
    string: "LAX Shop",
    reason:
      "Purchase product value matched against Zoho deal products; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/crm/handlers/crm-deal-sync-handler.ts",
    string: "LAX Bid",
    reason:
      "Purchase product value matched against Zoho deal products; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/zoho/artwork/listing/listing-presenters.ts",
    string: "Sold in LAX Bid (ATG)",
    reason:
      "Written to the Zoho LAX_Listing detail field; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "apps/worker/src/integrations/zoho/catalogue/catalogue-live-apply.ts",
    string: "LAX Shop refused the change.",
    reason:
      "Fallback text written to the Zoho LAX_Sync_Issue field in a catalogue hold; waits for the production Zoho rename (product names PR 8).",
  },
  {
    path: "packages/identity-contracts/src/clients.ts",
    string: "LAX Bid Web",
    reason:
      "OIDC client display names are identifiers the hosted sign-in matches on (hosted-auth/brand.ts); they never change.",
  },
  {
    path: "packages/identity-contracts/src/clients.ts",
    string: "lax.art Web",
    reason:
      "OIDC client display names are identifiers the hosted sign-in matches on (hosted-auth/brand.ts); they never change.",
  },
  {
    path: "packages/identity-contracts/src/clients.ts",
    string: "LAX Shop Web",
    reason:
      "OIDC client display names are identifiers the hosted sign-in matches on (hosted-auth/brand.ts); they never change.",
  },
  {
    path: "packages/identity-contracts/src/clients.ts",
    string: "LAX Account",
    reason:
      "OIDC client display names are identifiers the hosted sign-in matches on (hosted-auth/brand.ts); they never change.",
  },
  {
    path: "packages/marketing-ui/src/lax-mark.tsx",
    string: "LAX Bid",
    reason:
      "Accessible name of Bid's mark; it matches the Bid lockup images' own names, which are logos and do not follow the text rule.",
  },
];

/** The strings a product name may be read in: copy strings, attribute values and bare hosts. */
export function collectProductNameStrings(sourceText, fileName = "file.tsx") {
  const kind = /\.[cm]?tsx$|\.jsx$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true, kind);
  const pieces = [];
  const push = (node, parts) => {
    const text = parts.join(" … ").replace(/\s+/g, " ").trim();
    if (!text || isNonCopyPosition(node) || insideConsoleCall(node)) return;
    if (
      ts.isJsxAttribute(node.parent) &&
      ADDRESS_ATTRIBUTES.has(node.parent.name.getText(source))
    ) {
      return;
    }
    if (parsesAsUrl(text)) return;
    if (!ts.isJsxText(node) && BARE_HOST.test(text)) return;
    const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
    pieces.push({ line: line + 1, text });
  };
  const visit = (node) => {
    if (ts.isTypeNode(node) && !ts.isExpressionWithTypeArguments(node)) return;
    if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      push(node, [node.text]);
    } else if (ts.isTemplateExpression(node)) {
      push(node, [node.head.text, ...node.templateSpans.map((span) => span.literal.text)]);
    } else if (ts.isJsxText(node)) {
      push(node, [node.text]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return pieces;
}

/** Every product name written wrongly in a file's strings. */
export function findProductNameViolations(sourceText, fileName = "file.tsx") {
  const hits = [];
  for (const piece of collectProductNameStrings(sourceText, fileName)) {
    for (const match of piece.text.matchAll(PRODUCT_NAME)) {
      if (match[0] !== match[0].toLowerCase()) {
        hits.push({
          line: piece.line,
          text: match[0],
          string: piece.text,
          instead: match[0].toLowerCase(),
        });
      }
    }
    for (const match of piece.text.matchAll(DOMAIN_STYLE_PRODUCT_NAME)) {
      const name = match[0].toLowerCase().endsWith(".bid") ? "lax bid" : "lax art";
      const prefix = match[1] ? match[1].replace(".", " ") : "";
      hits.push({
        line: piece.line,
        text: match[0],
        string: piece.text,
        instead: `${prefix ? "an address, or " : ""}${name}`,
      });
    }
  }
  return hits;
}

/** Whether a repository path is copy the product-name rule reads. */
export function isProductNamePath(path) {
  if (!SOURCE_FILE.test(path) || TEST_FILE.test(path) || path.endsWith(".d.ts")) return false;
  if (/(^|\/)(testing|e2e)\//.test(path) || /\.test-util\./.test(path)) return false;
  if (path.split("/").some((segment) => SKIP_DIRS.has(segment) || segment === ".turbo"))
    return false;
  return PRODUCT_NAME_ROOTS.some((root) => path.startsWith(`${root}/`));
}

/** Lints `files` ([path, text] pairs) for product names; like lintClientCopy for exceptions. */
export function lintProductNames(files, exceptions = PRODUCT_NAME_EXCEPTIONS) {
  const named = new Set(exceptions.filter((entry) => entry.name).map((entry) => entry.name));
  const used = new Set();
  const violations = [];
  for (const [path, text] of files) {
    if (!isProductNamePath(path)) continue;
    for (const hit of findProductNameViolations(text, path)) {
      if (named.has(hit.text)) continue;
      const key = `${path}\0${hit.string}`;
      if (exceptions.some((entry) => entry.path && `${entry.path}\0${entry.string}` === key)) {
        used.add(key);
        continue;
      }
      violations.push({ path, ...hit });
    }
  }
  const stale = exceptions.filter(
    (entry) => entry.path && !used.has(`${entry.path}\0${entry.string}`),
  );
  return { violations, stale };
}

function productNameFiles() {
  return PRODUCT_NAME_ROOTS.flatMap((root) => listFiles(join(repoRoot, root))).map((full) => {
    const path = relative(repoRoot, full).split(sep).join("/");
    return [path, readFileSync(full, "utf8")];
  });
}

function main() {
  const missingReason = [...CLIENT_COPY_EXCEPTIONS, ...PRODUCT_NAME_EXCEPTIONS].filter(
    (entry) => !entry.reason?.trim(),
  );
  if (missingReason.length > 0) {
    console.error("Client copy exceptions need a reason:");
    for (const entry of missingReason)
      console.error(`  ${entry.path} (${entry.term ?? entry.name ?? entry.string})`);
    process.exit(1);
  }
  const { violations, stale } = lintClientCopy(repositoryFiles());
  for (const v of violations) {
    console.error(`${v.path}:${v.line}: "${v.term}" in client copy (say ${v.instead}): ${v.text}`);
  }
  for (const entry of stale) {
    console.error(`Stale client copy exception: ${entry.path} (${entry.term}); remove it.`);
  }
  const names = lintProductNames(productNameFiles());
  for (const v of names.violations) {
    console.error(`${v.path}:${v.line}: product name "${v.text}" (write ${v.instead}).`);
  }
  for (const entry of names.stale) {
    console.error(`Stale product name exception: ${entry.path} ("${entry.string}"); remove it.`);
  }
  if (
    violations.length > 0 ||
    stale.length > 0 ||
    names.violations.length > 0 ||
    names.stale.length > 0
  ) {
    process.exit(1);
  }
  console.log("client copy lint passed");
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
