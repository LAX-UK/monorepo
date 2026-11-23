import type { FieldContextValue } from "./field.js";

/**
 * `aria-required` for a control inside a required `Field` (CSW-16): every field is required unless
 * marked `optional`, and a screen reader is told so on the control. A control that sets the native
 * `required` itself already says it, so it gets nothing extra.
 */
export function fieldRequiredAttributes(
  field: FieldContextValue | null,
  nativeRequired: boolean | undefined,
): { "aria-required"?: true } {
  return field?.required && nativeRequired === undefined ? { "aria-required": true } : {};
}
