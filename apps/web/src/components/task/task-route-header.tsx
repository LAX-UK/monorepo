"use client";

import { TaskRouteHeaderTitle } from "@/components/task/task-route-header-title";
import { resolveAuctionsReturnTarget } from "@/lib/auth/auctions-return-target";
import { BACK_TO_AUCTIONS_LABEL } from "@/lib/auth/auctions-sign-in-notices";
import {
  AUCTIONS_SIGN_IN_BID_PATH,
  AUCTIONS_SIGN_OUT_FAILED_BID_PATH,
} from "@auction/identity-contracts/auctions-sign-in";
import { Button } from "@auction/ui/components/button";
import { cn } from "@auction/ui/lib/utils";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

type TaskBackLink = { href: string; label: string };

const GALLERY_BACK_LINK: TaskBackLink = { href: "/", label: "Back to gallery" };

/**
 * Task pages whose way back is not the gallery, by path prefix (the most specific first). The
 * LAX Auctions pages are a hand-off from the white-label site, so their way back is that site:
 * the exact page named by the link's own address parameter, else its home.
 */
const TASK_BACK_LINKS: ReadonlyArray<{ prefix: string; returnParam: string }> = [
  { prefix: AUCTIONS_SIGN_OUT_FAILED_BID_PATH, returnParam: "redirectUrl" },
  { prefix: AUCTIONS_SIGN_IN_BID_PATH, returnParam: "returnUrl" },
];

export function taskBackLinkFor(
  pathname: string,
  search: URLSearchParams,
  auctionsSite: URL,
): TaskBackLink {
  const entry = TASK_BACK_LINKS.find(({ prefix }) => pathname.startsWith(prefix));
  if (!entry) return GALLERY_BACK_LINK;
  return {
    href: resolveAuctionsReturnTarget(search.get(entry.returnParam), auctionsSite),
    label: BACK_TO_AUCTIONS_LABEL,
  };
}

function TaskHeaderBackLink({
  className,
  hidden,
  link,
}: {
  className?: string;
  hidden?: boolean;
  link: TaskBackLink;
}) {
  return (
    <Button
      variant="ghost"
      size="default"
      asChild
      className={cn(
        "min-h-[var(--tap-target-min,44px)] shrink-0 gap-1 px-2 font-label text-xs font-semibold text-on-surface-variant hover:text-on-surface",
        className,
      )}
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden ? true : undefined}
    >
      <Link href={link.href} aria-label={link.label}>
        <ChevronLeft className="size-4 shrink-0" aria-hidden />
        <span className="hidden sm:inline">{link.label}</span>
      </Link>
    </Button>
  );
}

/** Reads the page's query, so it sits in its own boundary and the rest of the header stays static. */
function BackLink({
  auctionsSite,
  ...rest
}: { auctionsSite: URL; className?: string; hidden?: boolean }) {
  const pathname = usePathname();
  const search = useSearchParams();
  return <TaskHeaderBackLink {...rest} link={taskBackLinkFor(pathname, search, auctionsSite)} />;
}

export function TaskRouteHeader({ auctionsSiteUrl }: { auctionsSiteUrl: string }) {
  const pathname = usePathname();
  const auctionsSite = new URL(auctionsSiteUrl);

  if (pathname.startsWith("/onboarding/")) return null;
  // Until the query is read, the way back is the site's home (or the gallery).
  const fallback = (props: { className?: string; hidden?: boolean }) => (
    <TaskHeaderBackLink
      {...props}
      link={taskBackLinkFor(pathname, new URLSearchParams(), auctionsSite)}
    />
  );

  return (
    <header className="sticky top-0 z-[var(--z-site-chrome,50)] border-b border-border-hairline bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto grid h-14 max-w-6xl grid-cols-[1fr_minmax(0,12rem)_1fr] items-center gap-2 px-4 sm:grid-cols-[1fr_minmax(0,16rem)_1fr] sm:px-6">
        <Suspense fallback={fallback({ className: "justify-self-start" })}>
          <BackLink auctionsSite={auctionsSite} className="justify-self-start" />
        </Suspense>
        <TaskRouteHeaderTitle />
        <Suspense
          fallback={fallback({
            className: "pointer-events-none invisible justify-self-end",
            hidden: true,
          })}
        >
          <BackLink
            auctionsSite={auctionsSite}
            className="pointer-events-none invisible justify-self-end"
            hidden
          />
        </Suspense>
      </div>
    </header>
  );
}
