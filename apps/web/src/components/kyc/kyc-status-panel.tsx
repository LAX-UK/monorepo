"use client";

import type { KycStatusSummaryDto } from "@/lib/data/dto/dashboard-dtos";
import { Notice, type NoticeTone } from "@auction/ui/lax/notice";
import {
  KYC_VERIFY_DESCRIPTION,
  type KycUiPhase,
  isKycSessionContinuable,
  kycStatusHint,
  kycStatusLabel,
  resolveKycFeedback,
} from "./kyc-copy";

type Props = {
  summary: KycStatusSummaryDto | null;
  phase?: KycUiPhase;
  className?: string;
};

export function KycStatusPanel({ summary, phase = "idle", className }: Props) {
  const feedback = resolveKycFeedback(summary);
  const label = kycStatusLabel(summary, phase);
  const hint = kycStatusHint(summary, phase);
  const status = summary?.status ?? "unverified";
  const requiresKyc = summary?.requiresKyc ?? false;

  const tone: NoticeTone =
    status === "approved"
      ? "success"
      : status === "rejected" || feedback.action === "retry"
        ? "danger"
        : feedback.needsResubmit ||
            requiresKyc ||
            phase === "submitted" ||
            isKycSessionContinuable(summary)
          ? "warning"
          : "info";

  return (
    <Notice tone={tone} title={label} {...(className ? { className } : {})}>
      <p>{hint}</p>
      {phase === "idle" && (feedback.action === "start" || isKycSessionContinuable(summary)) ? (
        <p className="mt-1">{KYC_VERIFY_DESCRIPTION}</p>
      ) : null}
    </Notice>
  );
}
