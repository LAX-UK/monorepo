"use client";

import { acceptStaffInvitationAction } from "@/lib/invitations/staff-invitation.actions";
import { Button } from "@auction/ui/lax/button";
import { Notice } from "@auction/ui/lax/notice";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

export function AcceptStaffInvitationButton({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function accept() {
    setError(null);
    startTransition(async () => {
      const result = await acceptStaffInvitationAction(token);
      if (result.ok) {
        router.replace(result.welcomePath);
        return;
      }
      setError(result.error);
    });
  }

  return (
    <div className="space-y-3">
      {error ? <Notice tone="danger" alert title={error} /> : null}
      <Button
        type="button"
        variant="primary"
        size="lg"
        className="w-full"
        disabled={pending}
        onClick={accept}
      >
        {pending ? "Accepting…" : "Accept access"}
      </Button>
    </div>
  );
}
