import { PRODUCTS, type Product } from "@auction/accounting-domain";
import { parseDailyCallBudget } from "@auction/accounting-zoho-books";
import { LONDON_TIME_ZONE, startOfDay } from "@auction/datetime";
import {
  BACKFILL_DEFAULT_LIMIT,
  type BooksBackfillInput,
  backfillMaxUnsent,
} from "../finance/accounting/books-backfill.service.js";

/** `--key value` and `--flag` options; anything else is refused. */
function options(argv: readonly string[], flags: readonly string[], keys: readonly string[]) {
  const values = new Map<string, string>();
  const set = new Set<string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] as string;
    if (arg === "--") continue;
    const name = arg.replace(/^--/, "");
    if (flags.includes(name)) set.add(name);
    else if (keys.includes(name) && argv[i + 1] !== undefined) {
      values.set(name, argv[i + 1] as string);
      i += 1;
    } else throw new Error(`unknown or incomplete option: ${arg}`);
  }
  return { values, set };
}

/** A London calendar day (`2027-01-01`) as its first instant. */
export function londonDayStart(day: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`not a day (YYYY-MM-DD): ${day}`);
  const noon = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(noon.getTime())) throw new Error(`not a day: ${day}`);
  return startOfDay(noon, LONDON_TIME_ZONE);
}

function instant(value: string, name: string): Date {
  const at = /^\d{4}-\d{2}-\d{2}$/.test(value) ? londonDayStart(value) : new Date(value);
  if (Number.isNaN(at.getTime())) throw new Error(`--${name} is not a time: ${value}`);
  return at;
}

function wholeNumber(value: string, name: string): number {
  if (!/^\d+$/.test(value)) throw new Error(`--${name} must be a whole number`);
  return Number(value);
}

/**
 * `books:backfill --product <p> --from <t> --to <t> [--after <id>] [--limit N]
 * [--dry-run]`
 */
export function parseBackfillArgs(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>> = {},
): BooksBackfillInput {
  const { values, set } = options(argv, ["dry-run"], ["product", "from", "to", "after", "limit"]);
  const product = values.get("product");
  if (!product || !(PRODUCTS as readonly string[]).includes(product)) {
    throw new Error(`--product must be one of ${PRODUCTS.join(", ")}`);
  }
  const from = values.get("from");
  const to = values.get("to");
  if (!from || !to) throw new Error("--from and --to are required");
  const after = values.get("after");
  const limit = values.get("limit");
  return {
    product: product as Product,
    from: instant(from, "from"),
    to: instant(to, "to"),
    afterId: after ? wholeNumber(after, "after") : null,
    limit: limit ? wholeNumber(limit, "limit") : BACKFILL_DEFAULT_LIMIT,
    // A share of the daily Books call budget: the unsent queue a backfill may add to.
    maxUnsent: backfillMaxUnsent(parseDailyCallBudget(env)),
    dryRun: set.has("dry-run"),
  };
}
