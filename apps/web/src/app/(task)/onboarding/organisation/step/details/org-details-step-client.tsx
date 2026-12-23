"use client";

import {
  patchOrgOnboardingProfileAction,
  postOrgOnboardingStepCompleteAction,
} from "@/app/(task)/onboarding/organisation/onboarding-actions";
import { useErrorPageTitle } from "@/lib/forms/use-form-error-summary";
import { WIZARD_COPY } from "@/lib/forms/wizard-copy";
import {
  ORG_DETAILS_FIELD_IDS as FIELD_IDS,
  type OrgDetailsErrors,
  type OrgDetailsField,
  orgDetailsSummaryItems,
  validateOrgDetails,
} from "@/lib/legal-entity/org-details-input";
import { orgOnboardingStepHref } from "@/lib/legal-entity/org-onboarding-resume";
import {
  checkOrgNameAction,
  createOrganizationAction,
} from "@/lib/legal-entity/organization-onboarding.actions";
import { Button } from "@auction/ui/lax/button";
import { laxDensityAttributes } from "@auction/ui/lax/density-attributes";
import { ErrorSummary } from "@auction/ui/lax/error-summary";
import { Field } from "@auction/ui/lax/field";
import { FieldRow } from "@auction/ui/lax/field-row";
import { TextInput } from "@auction/ui/lax/input";
import { NativeSelect } from "@auction/ui/lax/native-select";
import { Notice } from "@auction/ui/lax/notice";
import type { CreateOrganizationInput, PublicOrganisationSubkind } from "@auction/validators";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

const COUNTRY_OPTIONS = [
  "United Kingdom",
  "Ireland",
  "France",
  "Germany",
  "Italy",
  "Spain",
  "Netherlands",
  "Belgium",
  "Switzerland",
  "United States",
  "Canada",
  "Australia",
  "United Arab Emirates",
  "Hong Kong",
  "Singapore",
] as const;

const COUNTRY_SELECT_OPTIONS = COUNTRY_OPTIONS.map((country) => ({
  value: country,
  label: country,
}));

type Address = NonNullable<CreateOrganizationInput["primaryAddress"]>;

const EMPTY_ADDRESS: Address = {
  addressType: "registered_office",
  line1: "",
  line2: "",
  city: "",
  state: "",
  postalCode: "",
  country: "",
  isDefault: true,
};

type Props = {
  entityId?: string;
  subkind?: PublicOrganisationSubkind;
  fresh: boolean;
  initialDisplayName?: string;
  initialLegalName?: string;
  initialVat?: string;
  initialAddress?: Address;
};

export function OrgDetailsStepClient({
  entityId,
  subkind,
  fresh,
  initialDisplayName = "",
  initialLegalName = "",
  initialVat = "",
  initialAddress,
}: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [legalName, setLegalName] = useState(initialLegalName);
  const [vatNumber, setVatNumber] = useState(initialVat);
  // The country select always shows a country, so the value starts as the one it shows.
  const [address, setAddress] = useState<Address>(() => {
    const start = initialAddress ?? EMPTY_ADDRESS;
    return start.country ? start : { ...start, country: COUNTRY_OPTIONS[0] };
  });
  const [fieldErrors, setFieldErrors] = useState<OrgDetailsErrors>({});
  const [failedSubmits, setFailedSubmits] = useState(0);
  const summary = orgDetailsSummaryItems(fieldErrors);
  useErrorPageTitle(summary.length > 0);
  const [nameCheck, setNameCheck] = useState<{ available: boolean; suggestions: string[] } | null>(
    null,
  );
  const [checkingName, setCheckingName] = useState(false);

  useEffect(() => {
    if (entityId) return;
    if (displayName.trim().length < 2) {
      setNameCheck(null);
      return;
    }
    setCheckingName(true);
    const handle = setTimeout(async () => {
      const result = await checkOrgNameAction(displayName);
      setNameCheck(result);
      setCheckingName(false);
    }, 350);
    return () => clearTimeout(handle);
  }, [displayName, entityId]);

  const queryOpts = {
    ...(entityId ? { entityId } : {}),
    ...(fresh ? { fresh: true } : {}),
    ...(!entityId && subkind ? { subkind } : {}),
  };

  const backHref = orgOnboardingStepHref("type", queryOpts);

  function clearFieldError(field: OrgDetailsField) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const { [field]: _cleared, ...rest } = current;
      return rest;
    });
  }

  function updateAddress(field: keyof Address & OrgDetailsField, value: string) {
    setAddress((current) => ({ ...current, [field]: value }));
    clearFieldError(field);
  }

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!entityId && !subkind) {
      setError("Missing organisation type; go back to step 1.");
      return;
    }
    const errors = validateOrgDetails({
      displayName,
      address,
      displayNameTaken: !entityId && nameCheck !== null && !nameCheck.available,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setFailedSubmits((count) => count + 1);
      return;
    }

    startTransition(async () => {
      if (entityId) {
        const patch = await patchOrgOnboardingProfileAction(entityId, {
          displayName: displayName.trim(),
          legalName: legalName.trim() || undefined,
          vatNumber: vatNumber.trim() || undefined,
          primaryAddress: address,
        });
        if (!patch.ok) {
          setError(patch.error ?? "Could not save details.");
          return;
        }
        const done = await postOrgOnboardingStepCompleteAction(entityId, "details");
        if (!done.ok) {
          setError(done.error ?? "Could not mark details complete.");
          return;
        }
        router.push(
          orgOnboardingStepHref("documents", { entityId, ...(fresh ? { fresh: true } : {}) }),
        );
        return;
      }

      if (!subkind) {
        setError("Missing organisation type.");
        return;
      }

      const input: CreateOrganizationInput = {
        displayName: displayName.trim(),
        subkind,
        ...(legalName.trim() ? { legalName: legalName.trim() } : {}),
        ...(vatNumber.trim() ? { vatNumber: vatNumber.trim() } : {}),
        primaryAddress: address,
      };
      const res = await createOrganizationAction(input);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const id = res.entity.id;
      let step = await postOrgOnboardingStepCompleteAction(id, "details");
      for (let attempt = 0; !step.ok && attempt < 3; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        step = await postOrgOnboardingStepCompleteAction(id, "details");
      }
      if (!step.ok) {
        router.push(
          orgOnboardingStepHref("documents", { entityId: id, ...(fresh ? { fresh: true } : {}) }),
        );
        return;
      }
      router.push(
        orgOnboardingStepHref("documents", { entityId: id, ...(fresh ? { fresh: true } : {}) }),
      );
    });
  };

  return (
    <form
      {...laxDensityAttributes("client")}
      onSubmit={onSubmit}
      noValidate
      className="space-y-6 px-4"
    >
      <h2 className="text-xl font-semibold">Organisation details</h2>
      <ErrorSummary errors={summary} focusKey={failedSubmits} />
      <Field label="Display name" id={FIELD_IDS.displayName} error={fieldErrors.displayName}>
        <TextInput
          value={displayName}
          onChange={(e) => {
            setDisplayName(e.target.value);
            clearFieldError("displayName");
          }}
          autoComplete="organization"
          maxLength={200}
        />
      </Field>
      {!entityId ? (
        <div aria-live="polite" className="-mt-4">
          {checkingName ? (
            <p className="text-xs text-on-surface-variant">Checking availability…</p>
          ) : null}
          {nameCheck && !checkingName ? (
            <p className={`text-xs ${nameCheck.available ? "text-success" : "text-destructive"}`}>
              {nameCheck.available
                ? "Name is available."
                : `Name is taken. Try: ${nameCheck.suggestions.join(", ")}`}
            </p>
          ) : null}
        </div>
      ) : null}
      <Field label="Legal name" optional>
        <TextInput
          value={legalName}
          onChange={(e) => setLegalName(e.target.value)}
          autoComplete="off"
          maxLength={200}
        />
      </Field>
      <Field label="VAT number" optional>
        <TextInput
          value={vatNumber}
          onChange={(e) => setVatNumber(e.target.value)}
          autoComplete="off"
          maxLength={50}
        />
      </Field>
      <fieldset className="space-y-3 border-t pt-6">
        <legend className="text-sm font-semibold">Registered address</legend>
        <FieldRow from="md">
          <Field
            label="Line 1"
            id={FIELD_IDS.line1}
            error={fieldErrors.line1}
            className="md:col-span-2"
          >
            <TextInput
              value={address.line1}
              onChange={(e) => updateAddress("line1", e.target.value)}
              autoComplete="address-line1"
            />
          </Field>
          <Field label="Line 2" optional className="md:col-span-2">
            <TextInput
              value={address.line2 ?? ""}
              onChange={(e) => setAddress((current) => ({ ...current, line2: e.target.value }))}
              autoComplete="address-line2"
            />
          </Field>
          <Field label="City" id={FIELD_IDS.city} error={fieldErrors.city}>
            <TextInput
              value={address.city}
              onChange={(e) => updateAddress("city", e.target.value)}
              autoComplete="address-level2"
            />
          </Field>
          <Field label="County / state" optional>
            <TextInput
              value={address.state ?? ""}
              onChange={(e) => setAddress((current) => ({ ...current, state: e.target.value }))}
              autoComplete="address-level1"
            />
          </Field>
          <Field label="Postcode" id={FIELD_IDS.postalCode} error={fieldErrors.postalCode}>
            <TextInput
              value={address.postalCode}
              onChange={(e) => updateAddress("postalCode", e.target.value)}
              autoComplete="postal-code"
            />
          </Field>
          <Field label="Country" id={FIELD_IDS.country} error={fieldErrors.country}>
            <NativeSelect
              value={address.country}
              onValueChange={(value) => updateAddress("country", value)}
              options={COUNTRY_SELECT_OPTIONS}
              autoComplete="country-name"
            />
          </Field>
        </FieldRow>
      </fieldset>
      {error ? <Notice tone="danger" alert title={error} /> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="secondary" size="lg" asChild>
          <Link href={backHref}>{WIZARD_COPY.back}</Link>
        </Button>
        <Button type="submit" variant="primary" size="lg" disabled={pending}>
          {pending ? "Saving…" : "Continue"}
        </Button>
      </div>
    </form>
  );
}
