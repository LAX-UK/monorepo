import type { FieldErrors, FieldValues } from "react-hook-form";
import type { ErrorSummaryItem } from "./error-summary.js";
import { type FormErrors, useFormErrors } from "./use-form-errors.js";

/**
 * Adapter from react-hook-form's `formState.errors` to what `useFormErrors`, `ErrorSummary` and
 * `Field` take. Import it from `@auction/ui/lax/use-form-errors-rhf`, not the barrel: it only
 * imports react-hook-form types, so forms that do not use RHF pay nothing.
 */

export type RhfFormErrorsOptions<Values extends FieldValues = FieldValues> = {
  /** `formState.errors`. */
  errors: FieldErrors<Values> | undefined;
  /**
   * Field names in page order, as registered (`"email"`, `"items.0.name"`). Sets the summary
   * order and the field count: a name also covers the nested names under it. Errors on names not
   * listed follow, in the order RHF reports them.
   */
  fieldNames: readonly string[];
  /** The DOM id of the control for a field name. Defaults to the name itself. */
  fieldId?: ((name: string) => string) | undefined;
  /** Used when RHF holds an error without a message (a rule given as `true`). */
  fallbackMessage?: string | undefined;
};

export type RhfFormErrors = FormErrors & {
  /** Every error in page order, for `ErrorSummary` after `summaryOf`. */
  items: readonly ErrorSummaryItem[];
  /** What to hand `ErrorSummary errors`: nothing for a one-field form. */
  summary: readonly ErrorSummaryItem[];
  /** The message to give `Field error` for a field name, or null. */
  messageOf: (name: string) => string | null;
};

export const RHF_FALLBACK_MESSAGE = "Check this field";

const RESERVED = new Set(["ref", "message", "type", "types"]);

type FlatError = { name: string; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Walks RHF's nested error object (objects, arrays, `root`) into dotted names with messages. */
export function flattenRhfErrors(
  errors: unknown,
  fallbackMessage = RHF_FALLBACK_MESSAGE,
): FlatError[] {
  const out: FlatError[] = [];
  const walk = (node: unknown, path: string): void => {
    if (!isRecord(node)) return;
    const message = typeof node.message === "string" && node.message ? node.message : undefined;
    const isLeaf = message !== undefined || "type" in node;
    if (isLeaf && path) out.push({ name: path, message: message ?? fallbackMessage });
    for (const key of Object.keys(node)) {
      if (isLeaf && RESERVED.has(key)) continue;
      if (!isLeaf && key === "ref") continue;
      walk(node[key], path ? `${path}.${key}` : key);
    }
  };
  walk(errors, "");
  return out;
}

function rank(name: string, order: readonly string[]): number {
  const index = order.findIndex((entry) => name === entry || name.startsWith(`${entry}.`));
  return index === -1 ? order.length : index;
}

/** Pure form of the adapter: the summary items for RHF errors, in page order. */
export function rhfErrorItems<Values extends FieldValues>({
  errors,
  fieldNames,
  fieldId = (name) => name,
  fallbackMessage,
}: RhfFormErrorsOptions<Values>): { name: string; item: ErrorSummaryItem }[] {
  return flattenRhfErrors(errors, fallbackMessage)
    .map((error, position) => ({ error, position, rank: rank(error.name, fieldNames) }))
    .sort((a, b) => a.rank - b.rank || a.position - b.position)
    .map(({ error }) => ({
      name: error.name,
      item: { fieldId: fieldId(error.name), message: error.message },
    }));
}

/**
 * The error state of a react-hook-form form, in the kit's shape. A one-field form shows its
 * message inline only (`summary` is empty); two or more fields list the errors in the summary
 * and show each under its field.
 */
export function useRhfFormErrors<Values extends FieldValues>(
  options: RhfFormErrorsOptions<Values>,
): RhfFormErrors {
  const rule = useFormErrors({ fieldCount: options.fieldNames.length });
  const entries = rhfErrorItems(options);
  const items = entries.map((entry) => entry.item);
  const byName = new Map(entries.map((entry) => [entry.name, entry.item.message]));
  return {
    ...rule,
    items,
    summary: rule.summaryOf(items),
    messageOf: (name) => byName.get(name) ?? null,
  };
}
