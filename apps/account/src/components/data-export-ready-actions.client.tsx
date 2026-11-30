"use client";

import { Button, LoadingButton } from "@/components/account-button";
import { StepUpDialog } from "@/components/step-up-dialog.client";
import { useStepUp } from "@/components/use-step-up.client";
import { focusForResume } from "@/lib/focus-for-resume";
import { deleteDataExportCopyAction } from "@/server/application/data-export-actions.server";
import { DATA_EXPORT_FILE_ROUTE, DATA_EXPORT_ROUTE } from "@/server/domain/data-export-routes";
import { Input } from "@auction/ui/components/input";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

/**
 * Download and Delete this copy. Download is a plain form post that Account answers with a
 * redirect to the file, so it works without scripts. Coming back from signing in again, Download
 * is focused and prompted, but the person still presses it: opening a link never starts it.
 */
export function DataExportReadyActions({
  exportId,
  resume = false,
}: {
  exportId: string;
  resume?: boolean;
}) {
  const router = useRouter();
  const downloadRef = useRef<HTMLButtonElement>(null);
  const started = useRef(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const promptId = useId();
  const showPrompt = resume && !downloading;
  const stepUp = useStepUp({ returnTo: DATA_EXPORT_ROUTE });

  useEffect(() => {
    if (!resume || started.current) return;
    started.current = true;
    window.history.replaceState(null, "", DATA_EXPORT_ROUTE);
    focusForResume(downloadRef.current);
  }, [resume]);

  function deleteCopy() {
    setError(null);
    startTransition(async () => {
      const result = await deleteDataExportCopyAction(exportId);
      if (result.status === "deleted") {
        router.refresh();
        return;
      }
      if (result.status === "reauth_required") {
        stepUp.require({ reason: "delete_data_copy", retry: deleteCopy });
        return;
      }
      setError(result.message);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        <form
          method="post"
          action={DATA_EXPORT_FILE_ROUTE}
          className="contents"
          onSubmit={() => setDownloading(true)}
        >
          <Input type="hidden" name="id" value={exportId} />
          {resume ? <Input type="hidden" name="resumed" value="1" /> : null}
          <Button
            ref={downloadRef}
            type="submit"
            variant="cta"
            className="w-full sm:w-fit"
            aria-describedby={showPrompt ? promptId : undefined}
          >
            Download
          </Button>
        </form>
        <LoadingButton
          type="button"
          variant="outline"
          loading={pending}
          loadingLabel="Deleting…"
          className="w-full sm:w-fit"
          onClick={deleteCopy}
        >
          Delete this copy
        </LoadingButton>
      </div>
      <div aria-live="polite">
        {showPrompt ? (
          <p id={promptId} className="text-sm text-on-surface">
            Confirmed. Press Download to get your copy.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        ) : null}
      </div>
      <StepUpDialog stepUp={stepUp} />
    </div>
  );
}
