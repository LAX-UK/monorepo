"use client";

import { FormDirtyGuard } from "@/components/admin/form-dirty-guard";
import { PageCoverEditor } from "@/components/admin/page-covers/page-cover-editor";
import {
  type PageCoverDraft,
  type PageCoverErrors,
  draftDiffers,
  draftFromSaved,
  toRequestBody,
  validateDraft,
} from "@/lib/admin/page-covers/page-cover-form";
import { PAGE_PICTURES_PATH, type PageCoverPage } from "@/lib/admin/page-covers/page-cover-pages";
import {
  clearPageCoverAction,
  setPageCoverAction,
} from "@/lib/admin/page-covers/page-covers.actions";
import { notify } from "@/lib/ui/notify";
import { type PageTitleFit, pageTitleFit } from "@auction/domain";
import { ConfirmActionDialog, FormActions, Notice, StaffButton } from "@auction/staff-ui";
import type { AdminPageCover } from "@auction/types";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

type Props = {
  page: PageCoverPage;
  saved: AdminPageCover | null;
};

/** "3 lines on a desktop (the most is 2) and 4 on a phone (the most is 3)". */
function titleWarning(title: string, fit: PageTitleFit): string {
  const parts = fit.tooLong.map((size) =>
    size === "desktop"
      ? `${fit.lines.desktop} lines on a desktop (the most is 2)`
      : `${fit.lines.phone} lines on a phone (the most is 3)`,
  );
  return `“${title}” runs to ${parts.join(" and ")}. A shorter title keeps the cover tidy.`;
}

/**
 * Chooses, changes or removes one page's cover picture. The page around it shows the form as a
 * read-only view to staff who cannot edit, which leaves out the buttons that edit. A failure stays
 * on the form: the field it belongs to when it names one, otherwise a notice above the form.
 */
export function PageCoverForm({ page, saved }: Props) {
  const router = useRouter();
  const formId = useId();
  const [draft, setDraft] = useState<PageCoverDraft>(() => draftFromSaved(saved));
  const [attempted, setAttempted] = useState(false);
  const [failedSubmits, setFailedSubmits] = useState(0);
  const [serverErrors, setServerErrors] = useState<PageCoverErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const fit = pageTitleFit(page.title);
  const changed = draftDiffers(draft, saved);

  const backToList = () => router.push(PAGE_PICTURES_PATH);

  const save = () => {
    setAttempted(true);
    if (Object.keys(validateDraft(draft)).length > 0) {
      setFailedSubmits((count) => count + 1);
      return;
    }
    setFailure(null);
    setServerErrors({});
    startTransition(async () => {
      const result = await setPageCoverAction(page.key, toRequestBody(draft));
      if (!result.ok) {
        if (result.field) setServerErrors({ [result.field]: result.error });
        else setFailure(result.error);
        setFailedSubmits((count) => count + 1);
        return;
      }
      setDone(true);
      notify.success(`${page.label} picture saved`);
      backToList();
    });
  };

  const remove = () => {
    startTransition(async () => {
      const result = await clearPageCoverAction(page.key);
      setConfirmRemove(false);
      if (!result.ok) {
        setFailure(result.error);
        return;
      }
      setDone(true);
      notify.success(`${page.label} picture removed`);
      backToList();
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <FormDirtyGuard isDirty={changed && !done} label={`the ${page.label} picture`} />
      {fit.tooLong.length > 0 ? (
        <Notice tone="warning" title="The page title is long">
          {titleWarning(page.title, fit)}
        </Notice>
      ) : null}
      {failure ? (
        <Notice tone="danger" alert title="The picture did not change">
          {failure}
        </Notice>
      ) : null}

      <PageCoverEditor
        pageLabel={page.label}
        draft={draft}
        onChange={setDraft}
        serverErrors={serverErrors}
        attempted={attempted}
        failedSubmits={failedSubmits}
        disabled={pending}
        formId={formId}
        onSubmit={save}
      />

      <FormActions
        start={
          saved ? (
            <StaffButton
              edits
              variant="ghost"
              disabled={pending}
              onClick={() => setConfirmRemove(true)}
            >
              Remove picture
            </StaffButton>
          ) : null
        }
      >
        <StaffButton edits variant="ghost" disabled={pending} onClick={backToList}>
          Cancel
        </StaffButton>
        <StaffButton
          edits
          variant="primary"
          type="submit"
          form={formId}
          loading={pending}
          disabled={!changed}
        >
          Save picture
        </StaffButton>
      </FormActions>

      <ConfirmActionDialog
        open={confirmRemove}
        onOpenChange={(next) => {
          if (!pending) setConfirmRemove(next);
        }}
        title={`Remove the ${page.label} picture?`}
        description={`The page goes back to showing ${page.automatic}. You can choose a picture again at any time.`}
        confirmLabel="Remove picture"
        tone="danger"
        loading={pending}
        onConfirm={remove}
      />
    </div>
  );
}
