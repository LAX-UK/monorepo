/** Words for a catalogue fact Zoho does not hold yet, as on the Zoho-owned fields of an artwork. */
export const ZOHO_VALUE_NOT_SET = "Not in Zoho yet";

/**
 * One catalogue fact as Zoho holds it: the value, or "Not in Zoho yet" in muted text. A fact Zoho
 * owns is never shown as the table's empty dash, whose screen-reader word ("None") would otherwise
 * read, and copy, as a stray "None" under the label.
 */
export function ZohoCatalogueValue({ value }: { value: string | number | null }) {
  if (value === null || (typeof value === "string" && value.trim() === "")) {
    return <span className="text-staff-muted">{ZOHO_VALUE_NOT_SET}</span>;
  }
  return <>{String(value)}</>;
}
