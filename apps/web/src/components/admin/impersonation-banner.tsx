"use client";

import { ConfirmFormSubmit } from "@/components/admin/confirm-form-submit";
import { endAdminImpersonationAction } from "@/lib/legal-entity/acting-context.actions";
import { CLIENT_ROUTES } from "@/lib/navigation/client-routes";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { NoticeBanner } from "@auction/ui/lax/notice-banner";
import Link from "next/link";
import { useEffect, useState } from "react";

type Props = {
  entityName: string;
  expiresAtIso: string;
};

function formatRemaining(totalSeconds: number): string {
  if (totalSeconds <= 0) return "0:00";
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function ImpersonationBanner({ entityName, expiresAtIso }: Props) {
  const [remainingSec, setRemainingSec] = useState(() =>
    Math.max(0, Math.floor((Date.parse(expiresAtIso) - Date.now()) / 1000)),
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      setRemainingSec(Math.max(0, Math.floor((Date.parse(expiresAtIso) - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [expiresAtIso]);

  return (
    <div
      className="fixed inset-x-0 top-0 z-[200] shadow-md"
      style={{ height: "var(--impersonation-banner-height, 3.5rem)" }}
    >
      <NoticeBanner
        tone="danger"
        className="h-full sm:justify-between sm:gap-4"
        title={
          <>
            Impersonating <span className="font-semibold">{entityName}</span>
            <span className="ml-2 opacity-80">
              · Session ends in{" "}
              <span className="tabular-nums">{formatRemaining(remainingSec)}</span>
            </span>
          </>
        }
        actions={
          <>
            <ButtonLink
              href={CLIENT_ROUTES.home}
              Link={Link}
              variant="link"
              className="text-lax-on-danger"
            >
              View as client
            </ButtonLink>
            <form id="end-impersonation-form" action={endAdminImpersonationAction}>
              <ConfirmFormSubmit
                formId="end-impersonation-form"
                size="md"
                variant="secondary"
                className="border-lax-on-danger bg-lax-on-danger text-lax-danger-solid hover:bg-lax-on-danger/90"
                confirmTitle="End impersonation?"
                confirmBody="You will return to your staff session immediately."
                confirmLabel="End now"
                tone="warning"
              >
                End now
              </ConfirmFormSubmit>
            </form>
          </>
        }
      />
    </div>
  );
}
