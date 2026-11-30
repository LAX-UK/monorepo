import { LAX_RECORD_FIELDS, type LaxCatalogueRecord, isFromZoho } from "./zoho-field-ownership.js";

/**
 * The refusal an admin API gives when asked to change a field LAX copies from Zoho on a
 * Zoho-linked record. No input is drawn for such a field (it is shown "From Zoho" with "Open in
 * Zoho"), so this is the backstop for a stale form or a direct API call.
 */
export const MANAGED_IN_ZOHO = "managed_in_zoho" as const;
export const MANAGED_IN_ZOHO_STATUS = 409 as const;
export const MANAGED_IN_ZOHO_MESSAGE =
  "This comes from Zoho. Change it in Zoho. It arrives here by itself.";

export type ManagedInZohoRefusal = {
  code: typeof MANAGED_IN_ZOHO;
  status: typeof MANAGED_IN_ZOHO_STATUS;
  message: string;
  record: LaxCatalogueRecord;
  /** The fields that were refused, in the order asked. */
  fields: string[];
};

/**
 * The refusal for a change to a LAX record, or null when every field may be changed in LAX. A
 * record not linked to Zoho keeps every field editable. For a LAX Shop prints listing, "linked"
 * means the run is Zoho-linked and Zoho is the print catalogue master.
 */
export function managedInZohoRefusal(
  record: LaxCatalogueRecord,
  changedFields: readonly string[],
  context: { zohoLinked: boolean },
): ManagedInZohoRefusal | null {
  if (!context.zohoLinked) return null;
  const fields = changedFields.filter((field) => isFromZoho(record, field));
  if (fields.length === 0) return null;
  return {
    code: MANAGED_IN_ZOHO,
    status: MANAGED_IN_ZOHO_STATUS,
    message: MANAGED_IN_ZOHO_MESSAGE,
    record,
    fields,
  };
}

/** The fields of a LAX record staff may still edit in LAX when it is Zoho-linked. */
export function laxEditableFields(record: LaxCatalogueRecord): readonly string[] {
  return LAX_RECORD_FIELDS[record].laxOwned;
}
