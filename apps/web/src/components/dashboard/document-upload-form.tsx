"use client";

import { DocumentUploadField } from "@/components/forms/document-upload-field";
import type { DocumentUploadKind } from "@/components/forms/document-upload-field";
import { useUploadObjectLifecycle } from "@/hooks/use-upload-object-lifecycle";
import { DOCUMENT_UPLOAD_HELPER, documentKindLabel } from "@/lib/admin/document-kind-labels";
import type { ActionResult } from "@/lib/forms/form-result";
import { notify } from "@/lib/ui/notify";
import type { DocumentEntityKind, EntityDocument } from "@auction/types";
import { Button } from "@auction/ui/lax/button";
import { Field } from "@auction/ui/lax/field";
import { FieldRow } from "@auction/ui/lax/field-row";
import { TextInput } from "@auction/ui/lax/input";
import { NativeSelect } from "@auction/ui/lax/native-select";
import { Notice } from "@auction/ui/lax/notice";
import { useCallback, useRef, useState } from "react";

function uploadKindForEntity(entityKind: DocumentEntityKind): DocumentUploadKind {
  switch (entityKind) {
    case "lot":
      return "lot_document";
    case "sale":
      return "sale_document";
    case "submission":
      return "submission_document";
  }
}

export type DocumentUploadFormProps<TKind extends string> = {
  entityKind: DocumentEntityKind;
  entityId: string;
  kinds: readonly TKind[];
  attach: (input: {
    uploadObjectId: string;
    kind: TKind;
    label: string | null;
  }) => Promise<ActionResult<EntityDocument>>;
  /** The document once it is saved on the record. */
  onAttached: (document: EntityDocument) => void;
};

/**
 * Adds a document to a record in one step: choose its type, an optional label, then drop or
 * browse for the file. It uploads and attaches at once, says what it is doing, and offers to try
 * again when a file does not go through.
 */
export function DocumentUploadForm<TKind extends string>({
  entityKind,
  entityId,
  kinds,
  attach,
  onAttached,
}: DocumentUploadFormProps<TKind>) {
  const { uploadFile } = useUploadObjectLifecycle();
  const [kind, setKind] = useState<TKind>(kinds[0] as TKind);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryFile, setRetryFile] = useState<File | null>(null);

  const kindRef = useRef(kind);
  const labelRef = useRef(label);
  kindRef.current = kind;
  labelRef.current = label;
  const uploadKind = uploadKindForEntity(entityKind);

  const addDocument = useCallback(
    async (file: File) => {
      setBusy(true);
      setErrorMessage(null);
      setRetryFile(null);
      setStatusMessage(`Uploading ${file.name}…`);
      try {
        const uploaded = await uploadFile(file, uploadKind);
        setStatusMessage(`Saving ${file.name}…`);
        const res = await attach({
          uploadObjectId: uploaded.uploadObjectId,
          kind: kindRef.current,
          label: labelRef.current.trim() === "" ? null : labelRef.current.trim(),
        });
        if (!res.ok) throw new Error(res.error ?? "Could not save document");
        if (res.data === undefined) throw new Error("Invalid server response");
        onAttached(res.data);
        setLabel("");
        notify.success("Document added");
        setStatusMessage(null);
      } catch (e) {
        setErrorMessage(e instanceof Error ? e.message : "Could not add document");
        setRetryFile(file);
        setStatusMessage(null);
        throw e;
      } finally {
        setBusy(false);
      }
    },
    [attach, onAttached, uploadFile, uploadKind],
  );

  async function retryLastUpload() {
    if (!retryFile) return;
    try {
      await addDocument(retryFile);
    } catch {
      // The error shows in errorMessage.
    }
  }

  return (
    <div className="space-y-3">
      <FieldRow gap={3}>
        <Field label="Document type" id={`doc-kind-${entityId}`} disabled={busy}>
          <NativeSelect
            value={kind}
            onValueChange={setKind}
            options={kinds.map((k) => ({ value: k, label: documentKindLabel(k) }))}
          />
        </Field>
        <Field label="Label" optional id={`doc-label-${entityId}`} disabled={busy}>
          <TextInput
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={200}
            placeholder="e.g. Addendum A"
          />
        </Field>
      </FieldRow>

      <DocumentUploadField
        kind={uploadKind}
        busy={busy}
        dropzone
        helperText={DOCUMENT_UPLOAD_HELPER}
        inputId={`doc-file-${entityId}`}
        onFileSelected={addDocument}
      />

      <div className="space-y-2">
        {statusMessage ? (
          <output className="block text-lax-12 text-lax-muted">{statusMessage}</output>
        ) : null}
        {errorMessage ? (
          <Notice
            tone="danger"
            title={errorMessage}
            actions={
              retryFile ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={busy}
                  onClick={() => void retryLastUpload()}
                >
                  Retry
                </Button>
              ) : null
            }
          />
        ) : null}
      </div>
    </div>
  );
}
