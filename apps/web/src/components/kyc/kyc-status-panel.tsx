"use client";

import type { KycStatusSummaryDto } from "@/lib/data/dto/dashboard-dtos";
import { Notice, type NoticeTone } from "@auction/ui/lax/notice";
import {
  KYC_VERIFY_DESCRIPTION,
  type KycUiPhase,
  isKycInReview,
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

type ToneInput = {
  summary: KycStatusSummaryDto | null;
  phase: KycUiPhase;
  status: string;
  requiresKyc: boolean;
  feedback: ReturnType<typeof resolveKycFeedback>;
};

/** Warning is reserved for "you need to act"; waiting on a decision is information. */
function kycTone({ summary, phase, status, requiresKyc, feedback }: ToneInput): NoticeTone {
  if (status === "approved") return "success";
  if (status === "rejected" || feedback.action === "retry") return "danger";
  if (feedback.needsResubmit) return "warning";
  if (phase === "submitted" || phase === "processing" || isKycInReview(summary)) return "info";
  if (requiresKyc || isKycSessionContinuable(summary)) return "warning";
  return "info";
}

export function KycStatusPanel({ summary, phase = "idle", className }: Props) {
  const feedback = resolveKycFeedback(summary);
  const label = kycStatusLabel(summary, phase);
  const hint = kycStatusHint(summary, phase);
  const status = summary?.status ?? "unverified";
  const requiresKyc = summary?.requiresKyc ?? false;

  const tone = kycTone({ summary, phase, status, requiresKyc, feedback });

  return (
    <Notice tone={tone} title={label} {...(className ? { className } : {})}>
      <p>{hint}</p>
      {phase === "idle" && (feedback.action === "start" || isKycSessionContinuable(summary)) ? (
        <p className="mt-1">{KYC_VERIFY_DESCRIPTION}</p>
      ) : null}
    </Notice>
  );
}
