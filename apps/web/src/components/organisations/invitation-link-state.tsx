"use client";

import { AccountTilePlate } from "@/components/layout/account-switcher/account-tile";
import { hopUrl } from "@/lib/navigation/hop-href";
import type { InvitationLinkView } from "@/lib/organisations/invitation-link.vm";
import { Button } from "@auction/ui/lax/button";
import { EmptyState } from "@auction/ui/lax/empty-state";
import { Notice } from "@auction/ui/lax/notice";
import Link from "next/link";
import { useState } from "react";

type Props = {
  view: InvitationLinkView;
  /** Where "Accept invitation" posts. */
  acceptAction: string;
};

function AcceptForm({ label, action }: { label: string; action: string }) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <form
      method="post"
      action={action}
      onSubmit={(event) => {
        if (submitting) event.preventDefault();
        else setSubmitting(true);
      }}
      className="contents"
    >
      <Button type="submit" variant="primary" loading={submitting} data-testid="invitation-accept">
        {label}
      </Button>
    </form>
  );
}

/**
 * One state of an invitation link: the invitation to accept, or what became of it. Accepting is
 * a plain form post to the accept route (it works before scripts load, and nothing is accepted
 * by opening the page).
 */
export function InvitationLinkState({ view, acceptAction }: Props) {
  const art =
    view.art.kind === "tile"
      ? {
          name: "plinth" as const,
          tile: (
            <AccountTilePlate account={{ kind: "organisation", initials: view.art.initials }} />
          ),
        }
      : { name: view.art.name, tile: undefined };
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col">
      {view.retryNotice ? (
        <Notice tone="warning" title={view.retryNotice} className="mt-6" />
      ) : null}
      <EmptyState
        layout="page"
        headingLevel="h1"
        illustration={art.name}
        plate={art.tile}
        title={view.title}
        description={view.description}
        actions={
          <>
            {view.accept ? <AcceptForm label={view.accept.label} action={acceptAction} /> : null}
            {view.primary ? (
              <Button asChild variant="primary">
                {/* A plain link: the primary step can be an account hop, which needs a page load. */}
                <a href={hopUrl(view.primary.href)}>{view.primary.label}</a>
              </Button>
            ) : null}
            <Button asChild variant="secondary">
              <Link href={view.secondary.href}>{view.secondary.label}</Link>
            </Button>
          </>
        }
      />
    </div>
  );
}
