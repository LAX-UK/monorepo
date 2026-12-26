import { createHash } from "node:crypto";
import { STAFF_EDIT_LONG_VALUE_MAX } from "@auction/types";

/** One recorded value: dates as ISO strings, money as the strings the rows hold. */
export type StaffEditValue = string | number | boolean | null;

export type StaffEditChanges = Record<string, { from: StaffEditValue; to: StaffEditValue }>;

/**
 * A list of objects (the premium bands) as one stable JSON string: bands sorted by hammer
 * threshold, keys in order, numbers and money as strings. The same bands in another order or
 * with numbers written another way give the same string, so only a real change is recorded.
 */
function canonicalList(list: readonly unknown[], max: number): string | null {
  if (list.length === 0) return null;
  const rows = list.map((item) => {
    if (item === null || typeof item !== "object") return { value: String(item) };
    const row: Record<string, string> = {};
    for (const key of Object.keys(item).sort()) {
      const v = (item as Record<string, unknown>)[key];
      row[key] = v instanceof Date ? v.toISOString() : String(v);
    }
    return row;
  });
  const order = (row: Record<string, string>) => Number(row.hammerThresholdMinor ?? 0) || 0;
  rows.sort((x, y) => order(x) - order(y));
  const canonical = JSON.stringify(rows);
  if (canonical.length <= max) return canonical;
  // Too long for the audit record, which must never block an edit: a short deterministic
  // summary instead. The digest keeps two different long lists from reading as unchanged.
  const digest = createHash("sha256").update(canonical).digest("hex").slice(0, 12);
  return `${rows.length} bands, digest ${digest}`;
}

function recordable(field: string, value: unknown): StaffEditValue {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) return canonicalList(value, STAFF_EDIT_LONG_VALUE_MAX[field] ?? 500);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  return String(value);
}

/**
 * The listed fields whose value differs between two rows, as `{ field: { from, to } }`; `null`
 * when none differs. Both sides are read from stored rows, so money keeps the string the row
 * holds and an unchanged field never shows up.
 */
export function diffStaffEditFields(
  before: object,
  after: object,
  fields: readonly string[],
): StaffEditChanges | null {
  const b = before as Record<string, unknown>;
  const a = after as Record<string, unknown>;
  const changes: StaffEditChanges = {};
  for (const field of fields) {
    const from = recordable(field, b[field]);
    const to = recordable(field, a[field]);
    if (from !== to) changes[field] = { from, to };
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
