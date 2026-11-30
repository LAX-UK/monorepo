"use client";

import { LoadingButton } from "@/components/account-button";
import { StepUpDialog } from "@/components/step-up-dialog.client";
import { useStepUp } from "@/components/use-step-up.client";
import { focusForResume } from "@/lib/focus-for-resume";
import { requestDataExportAction } from "@/server/application/data-export-actions.server";
import { DATA_EXPORT_ROUTE, dataExportReturnTo } from "@/server/domain/data-export-routes";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

type Notice = { tone: "error" | "info"; message: string };

const resumePrompt = (label: string) => `Confirmed. Press ${label} to send your request.`;

const stepUpFailed = (label: string) =>
  `We couldn't confirm it's you, so nothing was requested. Press ${label} to try again.`;

/**
 * Asks for a copy. An old sign-in asks "Confirm it's you"; once confirmed in its window the request
 * runs again. When the window cannot open, the full-page sign-in returns here with `resume`: the
 * button is focused and the person is told to press it, because opening a link never makes the
 * request. That one press is tried once: if Identity still wants a newer sign-in, the person is
 * told rather than sent round again.
 */
export function RequestDataExportButton({
  label = "Request your data",
  resume = false,
}: {
  label?: string;
  /** This page was opened by the return from signing in again. */
  resume?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(
    resume ? { tone: "info", message: resumePrompt(label) } : null,
  );
  const started = useRef(false);
  // Only the first press after the return is a resumed one; later presses go through the dialog.
  const resumeUsed = useRef(false);
  const noticeId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const stepUp = useStepUp({ returnTo: dataExportReturnTo("request") });

  function request(resumed: boolean) {
    setNotice(null);
    startTransition(async () => {
      const result = await requestDataExportAction();
      switch (result.status) {
        case "requested":
        case "already_open":
          // A navigation to the plain page, which also drops the return's `resume` query.
          router.replace(DATA_EXPORT_ROUTE);
          return;
        case "limited":
          window.history.replaceState(null, "", DATA_EXPORT_ROUTE);
          setNotice({ tone: "info", message: result.message });
          return;
        case "reauth_required":
          if (resumed) {
            window.history.replaceState(null, "", DATA_EXPORT_ROUTE);
            setNotice({ tone: "error", message: stepUpFailed(label) });
            return;
          }
          stepUp.require({ reason: "request_data_copy", retry: () => request(false) });
          return;
        case "error":
          setNotice({ tone: "error", message: result.message });
          return;
      }
    });
  }

  useEffect(() => {
    if (!resume || started.current) return;
    started.current = true;
    window.history.replaceState(null, "", DATA_EXPORT_ROUTE);
    focusForResume(buttonRef.current);
  }, [resume]);

  return (
    <div className="flex flex-col gap-3">
      <LoadingButton
        type="button"
        variant="cta"
        ref={buttonRef}
        loading={pending}
        loadingLabel="Requesting…"
        className="w-full min-h-11 sm:w-fit"
        aria-describedby={notice ? noticeId : undefined}
        onClick={() => {
          const resumed = resume && !resumeUsed.current;
          resumeUsed.current = true;
          request(resumed);
        }}
      >
        {label}
      </LoadingButton>
      <div aria-live="polite">
        {notice ? (
          <p
            id={noticeId}
            role={notice.tone === "error" ? "alert" : undefined}
            className={notice.tone === "error" ? "text-sm text-error" : "text-sm text-on-surface"}
          >
            {notice.message}
          </p>
        ) : null}
      </div>
      <StepUpDialog stepUp={stepUp} />
    </div>
  );
}
