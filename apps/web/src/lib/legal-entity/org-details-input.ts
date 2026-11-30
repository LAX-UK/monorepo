import { errorCopy } from "@/lib/forms/error-copy";

/** The fields of the organisation details step that can fail, in the order they appear. */
export type OrgDetailsField = "displayName" | "line1" | "city" | "postalCode" | "country";

export type OrgDetailsErrors = Partial<Record<OrgDetailsField, string>>;

/** The control each field's error links to from the summary. */
export const ORG_DETAILS_FIELD_IDS: Readonly<Record<OrgDetailsField, string>> = {
  displayName: "org-display-name",
  line1: "org-address-line1",
  city: "org-address-city",
  postalCode: "org-address-postcode",
  country: "org-address-country",
};

export const ORG_DETAILS_ERRORS = {
  displayNameMissing: errorCopy.required("the organisation's display name"),
  displayNameTaken: "That name is already in use. Choose a different one",
  line1Missing: errorCopy.required("the first line of the address"),
  cityMissing: errorCopy.required("the town or city"),
  postalCodeMissing: errorCopy.required("the postcode"),
  countryMissing: errorCopy.requiredChoice("a country"),
} as const;

export type OrgDetailsDraft = {
  displayName: string;
  address: { line1: string; city: string; postalCode: string; country: string };
  /** The live check found the display name already taken. */
  displayNameTaken: boolean;
};

/** One sentence per invalid field; empty when the step can be saved. */
export function validateOrgDetails({
  displayName,
  address,
  displayNameTaken,
}: OrgDetailsDraft): OrgDetailsErrors {
  const errors: OrgDetailsErrors = {};
  if (!displayName.trim()) errors.displayName = ORG_DETAILS_ERRORS.displayNameMissing;
  else if (displayNameTaken) errors.displayName = ORG_DETAILS_ERRORS.displayNameTaken;
  if (!address.line1.trim()) errors.line1 = ORG_DETAILS_ERRORS.line1Missing;
  if (!address.city.trim()) errors.city = ORG_DETAILS_ERRORS.cityMissing;
  if (!address.postalCode.trim()) errors.postalCode = ORG_DETAILS_ERRORS.postalCodeMissing;
  if (!address.country.trim()) errors.country = ORG_DETAILS_ERRORS.countryMissing;
  return errors;
}

/** The summary's lines, in page order, each linking to its field. */
export function orgDetailsSummaryItems(
  errors: OrgDetailsErrors,
): { fieldId: string; message: string }[] {
  return (Object.keys(ORG_DETAILS_FIELD_IDS) as OrgDetailsField[]).flatMap((field) => {
    const message = errors[field];
    return message ? [{ fieldId: ORG_DETAILS_FIELD_IDS[field], message }] : [];
  });
}
