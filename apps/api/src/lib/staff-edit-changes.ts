/** One recorded value: dates as ISO strings, money as the strings the rows hold. */
export type StaffEditValue = string | number | boolean | null;

export type StaffEditChanges = Record<string, { from: StaffEditValue; to: StaffEditValue }>;

function recordable(value: unknown): StaffEditValue {
  if (value === undefined || value === null) return null;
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
    const from = recordable(b[field]);
    const to = recordable(a[field]);
    if (from !== to) changes[field] = { from, to };
  }
  return Object.keys(changes).length > 0 ? changes : null;
}
