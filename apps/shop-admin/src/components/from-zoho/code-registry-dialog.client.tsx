"use client";

import { useAdminAction } from "@/components/use-admin-action.client";
import {
  addArtistCode,
  addCollectionCode,
  addMakerCode,
} from "@/server/application/admin-code-registry-actions.server";
import type { AdminMutationResult } from "@/server/application/admin-mutation-result";
import {
  CODE_FIELD_LABEL,
  CODE_FORM_FIELDS,
  CODE_HINT,
  CODE_REGISTRY_ADD_LABEL,
  type CodeFormField,
  type CodeFormValues,
  type CodeRegistryKind,
  EMPTY_CODE_FORM,
  missingCodeFields,
  normaliseCodeInput,
} from "@/server/domain/code-registry.vm";
import { fieldErrorsFromIssues } from "@/server/domain/stock-location.vm";
import type { AdminCodeRegistry, AdminCodeRegistryWriteResult } from "@auction/shop-contracts";
import {
  EntityPicker,
  Field,
  FormErrorSummary,
  StaffFormDialog,
  TextInput,
} from "@auction/staff-ui";
import { useId, useState } from "react";

const DESCRIPTION: Record<CodeRegistryKind, string> = {
  artists:
    "Artists come from Zoho. Choose one that has no code yet. Once added, the code is never renamed or reused.",
  collections:
    "A collection belongs to one artist. Zoho offers its code in Collection_Code. Once added, it is never renamed or reused.",
  makers:
    "For watches, jewellery and objects. Zoho offers the code in Maker_Code. Once added, it is never renamed or reused.",
};

/**
 * Add one code to a registry (Administrator, with a recent sign-in). The fields are checked on
 * submit: what is missing here, the code's shape by shop-api with the shared rules. Every problem
 * is listed at the top and again beside its field; a code someone already uses is shown beside
 * Code. There is no edit: a code, once added, is fixed.
 */
export function CodeRegistryDialog({
  kind,
  registry,
  onClose,
}: {
  kind: CodeRegistryKind;
  registry: AdminCodeRegistry;
  onClose: () => void;
}) {
  const action = useAdminAction();
  const base = useId();
  const fieldId = (field: CodeFormField) => `${base}-${field}`;
  const fields = CODE_FORM_FIELDS[kind];
  const [values, setValues] = useState<CodeFormValues>(EMPTY_CODE_FORM);
  const [errors, setErrors] = useState<Partial<Record<CodeFormField, string>>>({});
  const [submits, setSubmits] = useState(0);
  const [failed, setFailed] = useState(false);

  const set = (field: CodeFormField, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    // After a failed submit, a field's error clears as soon as it is changed.
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  function write(): Promise<AdminMutationResult<AdminCodeRegistryWriteResult>> {
    const key = action.idempotencyKey;
    if (kind === "artists") {
      return addArtistCode({
        zohoArtistId: values.zohoArtistId,
        code: values.code,
        idempotencyKey: key,
      });
    }
    if (kind === "collections") {
      return addCollectionCode({
        artistCode: values.artistCode,
        code: values.code,
        name: values.name,
        idempotencyKey: key,
      });
    }
    return addMakerCode({ code: values.code, name: values.name, idempotencyKey: key });
  }

  async function submit() {
    const missing = missingCodeFields(kind, values);
    if (Object.keys(missing).length > 0) {
      setErrors(missing);
      setSubmits((count) => count + 1);
      return;
    }
    let named: Partial<Record<CodeFormField, string>> = {};
    const ok = await action.run(
      async () => {
        const result = await write();
        if (!result.ok && result.kind === "validation") {
          named = fieldErrorsFromIssues(result.issues, fields);
        }
        if (!result.ok && result.kind === "conflict") named = { code: result.message };
        return result;
      },
      `${values.code} added`,
      "add a code",
    );
    if (ok) {
      onClose();
      return;
    }
    setErrors(named);
    setFailed(Object.keys(named).length === 0);
    setSubmits((count) => count + 1);
  }

  const summary = fields.flatMap((field) =>
    errors[field]
      ? [{ fieldId: fieldId(field), message: `${CODE_FIELD_LABEL[field]}: ${errors[field]}` }]
      : [],
  );

  return (
    <>
      <StaffFormDialog
        open
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        title={CODE_REGISTRY_ADD_LABEL[kind]}
        description={DESCRIPTION[kind]}
        submitLabel={CODE_REGISTRY_ADD_LABEL[kind]}
        pending={action.pending}
        onSubmit={() => void submit()}
      >
        <FormErrorSummary focusKey={submits} errors={summary} />
        {failed ? action.error : null}
        {kind === "artists" ? (
          <Field
            id={fieldId("zohoArtistId")}
            label={CODE_FIELD_LABEL.zohoArtistId}
            description={
              registry.uncodedArtists.length === 0
                ? "Every artist from Zoho has a code."
                : "Artists whose works have come in from Zoho and have no code yet."
            }
            error={errors.zohoArtistId}
          >
            <EntityPicker
              value={values.zohoArtistId || null}
              onValueChange={(option) => set("zohoArtistId", option?.id ?? "")}
              options={registry.uncodedArtists.map((artist) => ({
                id: artist.zohoArtistId,
                label: artist.name,
              }))}
              placeholder="Choose an artist"
              searchPlaceholder="Search artists"
              emptyText={(query) => `No artist without a code matches "${query}".`}
              invalid={Boolean(errors.zohoArtistId)}
            />
          </Field>
        ) : null}
        {kind === "collections" ? (
          <Field
            id={fieldId("artistCode")}
            label={CODE_FIELD_LABEL.artistCode}
            description="Only artists with a code can have collections."
            error={errors.artistCode}
          >
            <EntityPicker
              value={values.artistCode || null}
              onValueChange={(option) => set("artistCode", option?.id ?? "")}
              options={registry.artists.map((artist) => ({
                id: artist.code,
                label: `${artist.name} (${artist.code})`,
              }))}
              placeholder="Choose an artist"
              searchPlaceholder="Search artists"
              emptyText={(query) => `No artist with a code matches "${query}".`}
              invalid={Boolean(errors.artistCode)}
            />
          </Field>
        ) : null}
        <Field
          id={fieldId("code")}
          label={CODE_FIELD_LABEL.code}
          description={CODE_HINT[kind]}
          error={errors.code}
        >
          <TextInput
            autoComplete="off"
            spellCheck={false}
            className="font-mono uppercase tabular-nums"
            maxLength={8}
            value={values.code}
            onChange={(event) => set("code", normaliseCodeInput(event.target.value))}
          />
        </Field>
        {kind === "artists" ? null : (
          <Field
            id={fieldId("name")}
            label={CODE_FIELD_LABEL.name}
            description={
              kind === "collections"
                ? 'What staff call the collection, for example "Garden at Chelsea".'
                : 'The brand or house, for example "Rolex".'
            }
            error={errors.name}
          >
            <TextInput
              autoComplete="off"
              maxLength={80}
              value={values.name}
              onChange={(event) => set("name", event.target.value)}
            />
          </Field>
        )}
      </StaffFormDialog>
      {action.stepUpDialog}
    </>
  );
}
