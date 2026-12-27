import { TYPE_ALIASES, TYPE_RULES, type TypeRule } from "./rules";

export type Finding = { path: string; message: string };
export type Report = { errors: Finding[]; warnings: Finding[] };

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isMissing = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

const isAbsoluteHttpUrl = (value: unknown): boolean => {
  if (typeof value !== "string") return false;
  try {
    const { protocol } = new URL(value);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?)?$/;
const isIsoDate = (value: unknown): boolean =>
  typeof value === "string" && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));

const typesOf = (node: Node): string[] => {
  const raw = node["@type"];
  return (Array.isArray(raw) ? raw : [raw]).filter((t): t is string => typeof t === "string");
};

function ruleFor(type: string, parentType: string | undefined): TypeRule | undefined {
  if (parentType && TYPE_RULES[`${parentType}>${type}`]) return TYPE_RULES[`${parentType}>${type}`];
  return TYPE_RULES[type] ?? TYPE_RULES[TYPE_ALIASES[type] ?? ""];
}

/** Every value of a property, so an array of URLs or nodes is checked entry by entry. */
const valuesOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);

function checkNode(
  node: Node,
  path: string,
  parentType: string | undefined,
  top: boolean,
  report: Report,
) {
  const types = typesOf(node);
  const checked = new Set<TypeRule>();
  for (const type of types) {
    const rule = ruleFor(type, parentType);
    if (!rule || checked.has(rule)) continue;
    checked.add(rule);
    for (const prop of rule.required) {
      if (isMissing(node[prop])) {
        report.errors.push({
          path,
          message: `${type} is missing required "${prop}" (${rule.docs})`,
        });
      }
    }
    for (const prop of top || !rule.recommendedAtTopOnly ? rule.recommended : []) {
      if (isMissing(node[prop])) {
        report.warnings.push({ path, message: `${type} is missing recommended "${prop}"` });
      }
    }
    if (rule.oneOfRecommended?.every((p) => isMissing(node[p]))) {
      report.warnings.push({
        path,
        message: `${type} has none of the recommended "${rule.oneOfRecommended.join('" / "')}"`,
      });
    }
    for (const prop of rule.urlProps ?? []) {
      for (const v of valuesOf(node[prop])) {
        if (!isMissing(v) && typeof v !== "object" && !isAbsoluteHttpUrl(v)) {
          report.errors.push({
            path,
            message: `${type} "${prop}" is not an absolute URL: ${String(v)}`,
          });
        }
      }
    }
    for (const prop of rule.dateProps ?? []) {
      if (!isMissing(node[prop]) && !isIsoDate(node[prop])) {
        report.errors.push({
          path,
          message: `${type} "${prop}" is not an ISO 8601 date: ${String(node[prop])}`,
        });
      }
    }
  }
}

function walk(
  value: unknown,
  path: string,
  parentType: string | undefined,
  top: boolean,
  report: Report,
) {
  if (Array.isArray(value)) {
    value.forEach((entry, i) => walk(entry, `${path}[${i}]`, parentType, top, report));
    return;
  }
  if (!isNode(value)) return;
  const own = typesOf(value);
  if (own.length > 0) checkNode(value, path, parentType, top, report);
  for (const [key, child] of Object.entries(value)) {
    if (key.startsWith("@")) continue;
    walk(
      child,
      `${path}.${key}`,
      own[0] ?? parentType,
      own[0] === "ListItem" && key === "item",
      report,
    );
  }
}

/** Validates already-parsed JSON-LD: one node, an array of nodes, or an `@graph`. */
export function validateJsonLd(data: unknown, label = "$"): Report {
  const report: Report = { errors: [], warnings: [] };
  const roots = Array.isArray(data) ? data : [data];
  roots.forEach((root, i) => {
    const path = Array.isArray(data) ? `${label}[${i}]` : label;
    if (!isNode(root)) {
      report.errors.push({ path, message: "JSON-LD is not an object" });
      return;
    }
    if (root["@context"] === undefined) {
      report.errors.push({ path, message: 'JSON-LD is missing "@context"' });
    }
    if (typesOf(root).length === 0 && !Array.isArray(root["@graph"])) {
      report.errors.push({ path, message: 'JSON-LD is missing "@type"' });
    }
    walk(Array.isArray(root["@graph"]) ? root["@graph"] : root, path, undefined, true, report);
  });
  return report;
}

/** Validates the text of one `<script type="application/ld+json">`. Invalid JSON is an error. */
export function validateJsonLdText(text: string, label = "$"): Report {
  try {
    return validateJsonLd(JSON.parse(text), label);
  } catch (error) {
    return {
      errors: [{ path: label, message: `invalid JSON: ${(error as Error).message}` }],
      warnings: [],
    };
  }
}

const SCRIPT_RE = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

/** The text of every JSON-LD script in a page's HTML. */
export function extractJsonLdScripts(html: string): string[] {
  return [...html.matchAll(SCRIPT_RE)].map((m) => m[1] ?? "");
}

/** Validates every JSON-LD script in the HTML; a page with none is an error. */
export function validateHtml(html: string, label: string): Report {
  const scripts = extractJsonLdScripts(html);
  const report: Report = { errors: [], warnings: [] };
  if (scripts.length === 0) {
    report.errors.push({ path: label, message: "no application/ld+json script in the page" });
  }
  scripts.forEach((text, i) => {
    const r = validateJsonLdText(text, `${label}#${i}`);
    report.errors.push(...r.errors);
    report.warnings.push(...r.warnings);
  });
  return report;
}

/** Image sitemap check: each `<url>` loc is absolute https, each `image:image` has an absolute https `image:loc`. */
export function validateSitemapXml(xml: string, label = "sitemap"): Report {
  const report: Report = { errors: [], warnings: [] };
  const isHttps = (u: string) => {
    try {
      return new URL(u.replace(/&amp;/g, "&")).protocol === "https:";
    } catch {
      return false;
    }
  };
  for (const [, block = ""] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = /<loc>([\s\S]*?)<\/loc>/.exec(block)?.[1]?.trim() ?? "";
    const path = `${label} ${loc || "(no loc)"}`;
    if (!isHttps(loc))
      report.errors.push({ path, message: `<loc> is not an absolute https URL: ${loc}` });
    for (const [, image = ""] of block.matchAll(/<image:image>([\s\S]*?)<\/image:image>/g)) {
      const imageLoc = /<image:loc>([\s\S]*?)<\/image:loc>/.exec(image)?.[1]?.trim();
      if (!imageLoc) {
        report.errors.push({ path, message: "<image:image> has no <image:loc>" });
      } else if (!isHttps(imageLoc)) {
        report.errors.push({
          path,
          message: `<image:loc> is not an absolute https URL: ${imageLoc}`,
        });
      } else if (/&(?!(amp|lt|gt|quot|apos);)/.test(imageLoc)) {
        report.errors.push({ path, message: `<image:loc> has an unescaped &: ${imageLoc}` });
      }
    }
  }
  return report;
}
