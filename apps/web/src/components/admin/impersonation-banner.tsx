"use client";

import { ConfirmFormSubmit } from "@/components/admin/confirm-form-submit";
import { endAdminImpersonationAction } from "@/lib/legal-entity/acting-context.actions";
import { CLIENT_ROUTES } from "@/lib/navigation/client-routes";
import { Notice, StaffButtonLink } from "@auction/staff-ui";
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

  // Rendered in the staff shell's banner slot, so it sits in the page flow above the top bar
  // and the page below it needs no padding.
  return (
    <Notice
      tone="danger"
      quiet
      data-impersonation-banner=""
      className="rounded-none border-x-0 border-t-0"
      title={
        <>
          Impersonating <span className="font-semibold break-words">{entityName}</span>
          <span className="ml-2 opacity-80">
            · Session ends in <span className="tabular-nums">{formatRemaining(remainingSec)}</span>
          </span>
        </>
      }
      actions={
        <>
          <StaffButtonLink href={CLIENT_ROUTES.home} Link={Link} variant="link">
            View as client
          </StaffButtonLink>
          <form id="end-impersonation-form" action={endAdminImpersonationAction}>
            <ConfirmFormSubmit
              formId="end-impersonation-form"
              size="md"
              variant="secondary"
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
  );
}
