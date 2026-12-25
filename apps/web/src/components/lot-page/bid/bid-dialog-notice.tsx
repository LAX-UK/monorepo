"use client";

import { laxAccountUrl } from "@/lib/lax-account-url";
import type { BidNotice, BidRemedy } from "@auction/domain";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice } from "@auction/ui/lax/notice";
import Link from "next/link";
import type { ReactNode } from "react";

/** Where the organisation's members and their limits are managed. */
const ORGANISATIONS_HREF = "/organisations";

type RemedyContext = {
  format: { money(amount: string): string };
  registerHref: string | null;
  onUseAmount: (amount: string) => void;
  /** Back to the amount field, for the remedies that ask for a different amount. */
  onChangeAmount: () => void;
};

/** Where a bidder goes to bid above what lax bid accepts online. */
const CLIENT_SERVICES_HREF = "/contact";

/**
 * One row per remedy, so a new way forward is a new row. A remedy that the confirm button already
 * carries (asking again at a new amount, trying again) needs no button of its own.
 */
const REMEDY_ACTIONS: Readonly<{
  [K in BidRemedy["kind"]]: (
    remedy: Extract<BidRemedy, { kind: K }>,
    ctx: RemedyContext,
  ) => ReactNode;
}> = {
  reconfirm: () => null,
  retry: () => null,
  close: () => null,
  none: () => null,
  use_amount: (remedy, ctx) => (
    <Button size="sm" variant="secondary" onClick={() => ctx.onUseAmount(remedy.amount)}>
      Use {ctx.format.money(remedy.amount)}
    </Button>
  ),
  register: (_remedy, ctx) =>
    ctx.registerHref ? (
      <ButtonLink href={ctx.registerHref} Link={Link} size="sm" variant="secondary">
        Register
      </ButtonLink>
    ) : null,
  cancel_deletion: () => (
    <ButtonLink
      href={laxAccountUrl("/account/security/delete")}
      Link={Link}
      size="sm"
      variant="secondary"
    >
      Cancel deletion
    </ButtonLink>
  ),
  contact_client_services: (remedy, ctx) => (
    <>
      {remedy.canChange ? (
        <Button size="sm" variant="secondary" onClick={ctx.onChangeAmount}>
          Change amount
        </Button>
      ) : null}
      <ButtonLink href={CLIENT_SERVICES_HREF} Link={Link} size="sm" variant="secondary">
        Contact client services
      </ButtonLink>
    </>
  ),
  limit_help: () => (
    <ButtonLink href={ORGANISATIONS_HREF} Link={Link} size="sm" variant="secondary">
      Ask an admin
    </ButtonLink>
  ),
};

function actionFor(remedy: BidRemedy, ctx: RemedyContext): ReactNode {
  // Each row takes its own remedy; the table is looked up by that same kind.
  const build = REMEDY_ACTIONS[remedy.kind] as (remedy: BidRemedy, ctx: RemedyContext) => ReactNode;
  return build(remedy, ctx);
}

/**
 * Why the bid didn't go through, in plain words, with the one thing to do next. An alert, so a
 * screen reader hears it at once; the confirm button points back to it as its description.
 */
export function BidDialogNotice({
  id,
  notice,
  ...ctx
}: { id: string; notice: BidNotice } & RemedyContext) {
  const actions = actionFor(notice.remedy, ctx);
  return (
    <div id={id}>
      {/* The dialog is narrow at any viewport, so the text runs full width and the actions sit
          under it, lined up with it, inside the notice body rather than in the kit's side slot.
          They wrap, so two labelled buttons never push the notice wider than the dialog, and
          share the row on a phone so they do not wrap ragged. */}
      <Notice tone={notice.tone} title={notice.title} alert>
        <p className="m-0">{notice.detail}</p>
        {actions ? (
          <div className="mt-2.5 flex flex-wrap gap-2 max-sm:[&>*]:flex-1">{actions}</div>
        ) : null}
      </Notice>
    </div>
  );
}
