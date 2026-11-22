import type { ErrorSummaryItem } from "@auction/ui/lax/error-summary";
import type { FieldErrors } from "react-hook-form";

/** The fields of the account onboarding form, in the order they appear on the page. */
export type AccountOnboardingField = "firstName" | "lastName" | "persona" | "phone" | "acceptTerms";

/** The control each field's error links to from the summary. */
export const ACCOUNT_ONBOARDING_FIELD_IDS: Readonly<Record<AccountOnboardingField, string>> = {
  firstName: "onboarding-first-name",
  lastName: "onboarding-last-name",
  /** The first persona card: a radio group is reached through its first option. */
  persona: "onboarding-persona-individual",
  /** `PhoneNumberField` gives its number input the field's id. */
  phone: "onboarding-phone",
  acceptTerms: "onboarding-accept-terms",
};

type ErrorNode = { message?: unknown; [key: string]: unknown } | undefined;

function messageOf(node: ErrorNode): string | undefined {
  return typeof node?.message === "string" && node.message ? node.message : undefined;
}

/**
 * One sentence per invalid field. The phone check reports on `phone.number`, so the phone's
 * message is read from there when the field itself has none.
 */
export function accountOnboardingFieldErrors(
  errors: FieldErrors,
): Partial<Record<AccountOnboardingField, string>> {
  const nodes = errors as Record<string, ErrorNode>;
  const phone = nodes.phone;
  const out: Partial<Record<AccountOnboardingField, string>> = {};
  for (const field of Object.keys(ACCOUNT_ONBOARDING_FIELD_IDS) as AccountOnboardingField[]) {
    const message =
      field === "phone"
        ? (messageOf(phone) ?? messageOf(phone?.number as ErrorNode))
        : messageOf(nodes[field]);
    if (message) out[field] = message;
  }
  return out;
}

/** The summary's lines, in page order, each linking to its field. */
export function accountOnboardingSummaryItems(
  fieldErrors: Partial<Record<AccountOnboardingField, string>>,
): ErrorSummaryItem[] {
  return (Object.keys(ACCOUNT_ONBOARDING_FIELD_IDS) as AccountOnboardingField[]).flatMap(
    (field) => {
      const message = fieldErrors[field];
      return message ? [{ fieldId: ACCOUNT_ONBOARDING_FIELD_IDS[field], message }] : [];
    },
  );
}
