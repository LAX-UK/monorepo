"use client";

import { useViewerMayTakePart } from "@/lib/auth/use-viewer-may-take-part";
import { atgHeartWithheld } from "@/lib/catalog/atg-grid-heart";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";
import type { MouseEvent } from "react";
import { emitQuickLookCta } from "./lot-quick-look-analytics";
import { QuickLookShareButton, QuickLookWatchButton } from "./quick-look-actions";
import type { QuickLookMainAction } from "./quick-look-bid-action";
import type { LotQuickLookOpenOptions, LotQuickLookVM } from "./types";

type Props = {
  vm: LotQuickLookVM;
  options: LotQuickLookOpenOptions;
  /** The main action (`quickLookMainAction`), decided once by the dialog for the lot's lifecycle. */
  action: QuickLookMainAction;
  onCtaNavigate: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** Navigates to `href` replacing the quick look's history entry, and closes it. */
  onSignInNavigate: (href: string) => void;
};

/**
 * The sticky footer: Watch and Share as one pair on the left, the main action on the right,
 * labelled for the viewer exactly as the lot card and lot page label it.
 */
export function QuickLookFooter({ vm, options, action, onCtaNavigate, onSignInNavigate }: Props) {
  // The session's answer, not the opener's, so staff get the same rule wherever it was opened from.
  const mayTakePart = useViewerMayTakePart();
  const loginNextPath = options.loginNextPath ?? vm.href;
  const shareBase = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const shareUrl = vm.href.startsWith("http")
    ? vm.href
    : `${shareBase.replace(/\/$/, "")}${vm.href}`;

  return (
    <div className="sticky bottom-0 flex shrink-0 items-center justify-between gap-3 bg-lax-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
      <div className="flex items-center gap-2">
        {atgHeartWithheld(vm.external, vm.status, mayTakePart) ? null : (
          <QuickLookWatchButton
            // One lot's message never carries over to the next lot of the deck; its saved state is
            // the visit's (`WatchlistStoreProvider`), so it is right when the deck comes back.
            key={vm.id}
            lotId={vm.id}
            lotTitle={vm.title}
            initialWatching={options.watchedLotIds.includes(vm.id)}
            isAuthenticated={options.isAuthenticated}
            loginNextPath={loginNextPath}
            onSignInNavigate={onSignInNavigate}
          />
        )}
        <QuickLookShareButton url={shareUrl} title={vm.title} />
      </div>
      {action?.kind === "sign_in" ? (
        <Button
          variant="primary"
          size="lg"
          onClick={() => {
            emitQuickLookCta(vm.id, "sign_in");
            onSignInNavigate(`/login?next=${encodeURIComponent(loginNextPath)}`);
          }}
        >
          {action.label}
        </Button>
      ) : action ? (
        <ButtonLink
          Link={Link}
          variant="primary"
          size="lg"
          href={action.href}
          replace
          onClick={(event) => {
            emitQuickLookCta(vm.id, action.kind);
            onCtaNavigate(event);
          }}
        >
          {action.label}
        </ButtonLink>
      ) : null}
    </div>
  );
}

/**
 * The way through to the full lot page, at the top of the quick look so it is in view without
 * scrolling. Primary when there is no main action to take that place; while one may still appear
 * (the viewer or the lot is being read) it is already the variant it will be beside that action.
 */
export function QuickLookViewLotLink({
  vm,
  onCtaNavigate,
  hasMainAction,
}: Pick<Props, "vm" | "onCtaNavigate"> & { hasMainAction: boolean }) {
  return (
    <ButtonLink
      Link={Link}
      variant={hasMainAction ? "secondary" : "primary"}
      size="sm"
      href={vm.href}
      replace
      onClick={(event) => {
        emitQuickLookCta(vm.id, "view_lot");
        onCtaNavigate(event);
      }}
    >
      View lot
    </ButtonLink>
  );
}
