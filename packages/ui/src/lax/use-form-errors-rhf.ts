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
  /**
   * The DOM id of the `<form>`. Form-level errors (`errors.root`, `errors.root.serverError`) have
   * no control, so their summary line links to the form; without it they show as plain text.
   */
  formId?: string | undefined;
};

/**
 * The base hook's `fail`, `failedSubmits` and `announce` are not exposed: a react-hook-form form
 * counts its own submits (`formState.submitCount` is the summary's `focusKey`) and moves focus with
 * RHF, so the adapter never drives them.
 */
export type RhfFormErrors = Omit<FormErrors, "fail" | "failedSubmits" | "announce"> & {
  /** Every error in page order, for `ErrorSummary` after `summaryOf`. */
  items: readonly ErrorSummaryItem[];
  /** What to hand `ErrorSummary errors`: nothing for a one-field form. */
  summary: readonly ErrorSummaryItem[];
  /** The message to give `Field error` for a field name, or null. */
  messageOf: (name: string) => string | null;
};

export const RHF_FALLBACK_MESSAGE = "Check this field";

type FlatError = {
  name: string;
  message: string;
  /** Form-level (`errors.root`, `errors.root.*`): no control to point at. */
  form?: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Plain objects and arrays only: a `ref` holding a DOM element is not walked. */
function isPlain(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null || Array.isArray(value);
}

/** The shape of an RHF `FieldError`: a string `type` and a string-or-absent `message`. */
function hasErrorShape(node: Record<string, unknown>): boolean {
  return (
    typeof node.type === "string" &&
    (node.message === undefined || typeof node.message === "string")
  );
}

/**
 * Whether the value under a reserved key is a child field rather than the error's own metadata:
 * `ref` is a DOM element or a plain object RHF stored; `types` is a record of strings. A child
 * field named like them is an error-shaped object that carries its own `ref` or `message`.
 */
function isChildField(value: unknown): boolean {
  return (
    isPlain(value) && hasErrorShape(value) && ("ref" in value || typeof value.message === "string")
  );
}

const METADATA = new Set(["ref", "message", "type", "types"]);

/**
 * Walks RHF's nested error object (objects, arrays, `root`) into dotted names with messages. An
 * error is recognised by shape, so a group with a child field called `type`, `message`, `ref` or
 * `types` is still a group; a group that is itself in error (array or object level rules) yields
 * an item under its own name and its children are still walked.
 */
export function flattenRhfErrors(
  errors: unknown,
  fallbackMessage = RHF_FALLBACK_MESSAGE,
): FlatError[] {
  const out: FlatError[] = [];
  const push = (name: string, node: Record<string, unknown>, form: boolean): void => {
    const message = typeof node.message === "string" && node.message ? node.message : undefined;
    if (out.some((e) => e.name === name && e.message === (message ?? fallbackMessage))) return;
    out.push({ name, message: message ?? fallbackMessage, ...(form ? { form: true } : {}) });
  };
  const walk = (node: unknown, path: string, form: boolean): void => {
    if (!isRecord(node)) return;
    if (path && hasErrorShape(node)) push(path, node, form);
    // `root` first: integer keys always enumerate before it, but the group's own error leads.
    const keys = Object.keys(node).sort((a, b) => Number(b === "root") - Number(a === "root"));
    for (const key of keys) {
      const value = node[key];
      if (!isRecord(value)) continue;
      if (METADATA.has(key) && !isChildField(value)) continue;
      if (key === "root" && path) {
        // RHF's group-level error: it belongs to the group itself.
        if (isPlain(value) && hasErrorShape(value)) push(path, value, form);
        walk(
          Object.fromEntries(
            Object.entries(value).filter(([k]) => k !== "type" && k !== "message"),
          ),
          path,
          form,
        );
        continue;
      }
      walk(value, path ? `${path}.${key}` : key, form || (!path && key === "root"));
    }
  };
  walk(errors, "", false);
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
  formId,
}: RhfFormErrorsOptions<Values>): { name: string; item: ErrorSummaryItem }[] {
  return flattenRhfErrors(errors, fallbackMessage)
    .map((error, position) => ({
      error,
      position,
      rank: error.form ? -1 : rank(error.name, fieldNames),
    }))
    .sort((a, b) => a.rank - b.rank || a.position - b.position)
    .map(({ error }) => ({
      name: error.name,
      item: error.form
        ? { ...(formId ? { fieldId: formId } : {}), message: error.message }
        : { fieldId: fieldId(error.name), message: error.message },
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
  const {
    fail: _fail,
    failedSubmits: _failedSubmits,
    announce: _announce,
    ...rule
  } = useFormErrors({ fieldCount: options.fieldNames.length });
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
