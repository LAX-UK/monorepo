"use client";

import { LotCatalogueImagesField } from "@/components/admin/lot-catalogue-images-field";
import { StaleEditNotice } from "@/components/admin/stale-edit-notice";
import { useStaleEdit } from "@/components/admin/use-stale-edit";
import { type LotImageSaveEntry, useLotImagesSave } from "@/lib/admin/lots/use-lot-images-save";
import { FormActions, Notice, Section, StaffButton, UnsavedChangesGuard } from "@auction/staff-ui";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Props = {
  lotId: string;
  initialImages: string[];
  initialAlts: (string | undefined)[];
  /** Staff who cannot edit the catalogue see the photos without the tools. */
  canEdit?: boolean;
  /** The lot's `updatedAt` as the page loaded it, sent with a save so a change by someone else is not overwritten. */
  loadedUpdatedAt?: string | undefined;
};

/**
 * The lot's photos: upload, order (the first is the main image in listings), alt text and
 * removal, saved together. Leaving with unsaved changes asks first; a failed save stays here.
 */
export function LotImagesTabBoard({
  lotId,
  initialImages,
  initialAlts,
  canEdit = true,
  loadedUpdatedAt,
}: Props) {
  const router = useRouter();
  const saved = initialImages.map((key, i) => ({ key, alt: initialAlts[i] ?? "" }));
  const [entries, setEntries] = useState<LotImageSaveEntry[]>(saved);
  const [dirty, setDirty] = useState(false);
  const savedRef = useRef(saved);
  savedRef.current = saved;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  // Set when the photos saved but their alt text did not: the page then holds the new photos with
  // the old alt text, which is not someone else's change, and what the person typed is still unsaved.
  const partialRef = useRef(false);
  const staleEdit = useStaleEdit(
    loadedUpdatedAt,
    // Photos the person has changed keep their order and alt text; otherwise the board shows the current ones.
    () => {
      if (!dirtyRef.current) setEntries(savedRef.current);
    },
    {
      defaults: saved,
      current: () =>
        partialRef.current &&
        entries.map((e) => e.key).join("\n") === saved.map((e) => e.key).join("\n")
          ? saved
          : entries,
    },
  );
  const { save, pending, lastResult, error } = useLotImagesSave(lotId, staleEdit);

  useEffect(() => {
    partialRef.current = lastResult === "partial";
    // A partial save keeps the board dirty: the alt text typed is not saved, and Save retries it.
    if (lastResult === "ok") setDirty(false);
  }, [lastResult]);

  return (
    <Section
      title="Photos"
      description="The first photo is the main image in listings and the catalogue."
    >
      <div className="flex flex-col gap-4">
        {staleEdit.stale ? (
          <StaleEditNotice
            record="lot"
            currentUpdatedAt={staleEdit.stale.currentUpdatedAt}
            onReload={staleEdit.reload}
          />
        ) : null}
        {error ? (
          <Notice tone={lastResult === "partial" ? "warning" : "danger"} title={error} alert />
        ) : null}
        <LotCatalogueImagesField
          value={entries}
          onChange={(next) => {
            setEntries(next);
            setDirty(true);
          }}
          disabled={!canEdit || pending}
        />
        {canEdit && dirty ? (
          <FormActions
            start={<span className="text-staff-sm text-staff-muted">Unsaved changes</span>}
          >
            <StaffButton
              type="button"
              variant="primary"
              loading={pending}
              onClick={() => save(entries)}
            >
              Save photos
            </StaffButton>
          </FormActions>
        ) : null}
      </div>
      <UnsavedChangesGuard
        dirty={canEdit && dirty}
        label="these photos"
        navigate={router.push}
        interceptBack={false}
      />
    </Section>
  );
}
