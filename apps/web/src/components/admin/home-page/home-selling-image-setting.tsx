"use client";

import { StaffSingleImage } from "@/components/admin/media/staff-single-image";
import { setHomeSellingImageAction } from "@/lib/admin/home-page/home-selling-image.actions";
import { notify } from "@/lib/ui/notify";
import { Notice, Section, StaffButton } from "@auction/staff-ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/**
 * The still picture beside "Thinking of selling?" on the home page. The band shows works sold in
 * recent sales first, then highlights of the sale coming up; this picture shows only when there
 * are neither, in place of the empty placeholder. A failure stays in the section.
 */
export function HomeSellingImageSetting({
  imageKey,
  canEdit,
}: {
  imageKey: string | null;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<string | null>(imageKey);
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();
  const changed = draft !== imageKey;

  const save = (next: string | null) => {
    setError(null);
    startTransition(async () => {
      const result = await setHomeSellingImageAction(next);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      notify.success(next ? "Selling picture saved" : "Selling picture removed");
      router.refresh();
    });
  };

  return (
    <Section
      title="Selling picture"
      description="Shown beside “Thinking of selling?” only when no recent sale sold a work and no sale is coming up with highlights. Otherwise the band shows those works."
    >
      <div className="flex flex-col gap-4">
        {error ? (
          <Notice tone="danger" alert title="The picture did not change">
            {error}
          </Notice>
        ) : null}
        <StaffSingleImage
          kind="sale_cover"
          value={draft}
          onChange={setDraft}
          noun="selling picture"
          disabled={!canEdit || saving}
        />
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            <StaffButton size="sm" disabled={!changed || saving} onClick={() => save(draft)}>
              {draft ? "Save picture" : "Remove picture"}
            </StaffButton>
            {changed ? (
              <StaffButton
                size="sm"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setDraft(imageKey);
                  setError(null);
                }}
              >
                Undo
              </StaffButton>
            ) : null}
          </div>
        ) : (
          <p className="text-staff-sm text-staff-muted">
            Only staff who can edit sales can change it.
          </p>
        )}
      </div>
    </Section>
  );
}
