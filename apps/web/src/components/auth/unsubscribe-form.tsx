"use client";

import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import { AUTH_FOOTER_LINK_ROW } from "@/lib/auth/auth-link-classes";
import { confirmUnsubscribe } from "@/lib/data/http/email-unsubscribe.client";
import { Button } from "@auction/ui/lax/button";
import { Notice } from "@auction/ui/lax/notice";
import Link from "next/link";
import { useState, useTransition } from "react";

export function UnsubscribeForm({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (done) {
    return (
      <div className="flex flex-col gap-6">
        <Notice tone="success" title="Your email preference has been updated." />
        <Button asChild {...TASK_PRIMARY_BUTTON}>
          <Link href="/settings#alerts" prefetch>
            Manage all preferences
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {error ? <Notice tone="danger" alert title={error} /> : null}
      <Button
        type="button"
        {...TASK_PRIMARY_BUTTON}
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(() => {
            void (async () => {
              const result = await confirmUnsubscribe(token);
              if (result.ok) {
                setDone(true);
                return;
              }
              setError(result.error);
            })();
          });
        }}
      >
        {pending ? "Updating…" : "Confirm unsubscribe"}
      </Button>
      <Link href="/login" className={`text-center ${AUTH_FOOTER_LINK_ROW}`}>
        Sign in to manage preferences instead
      </Link>
    </div>
  );
}
