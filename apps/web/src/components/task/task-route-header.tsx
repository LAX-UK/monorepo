"use client";

import { TaskRouteHeaderTitle } from "@/components/task/task-route-header-title";
import { resolveAuctionsReturnTarget } from "@/lib/auth/auctions-return-target";
import { BACK_TO_AUCTIONS_LABEL } from "@/lib/auth/auctions-sign-in-notices";
import {
  AUCTIONS_SIGN_IN_BID_PATH,
  AUCTIONS_SIGN_OUT_FAILED_BID_PATH,
} from "@auction/identity-contracts/auctions-sign-in";
import { Button } from "@auction/ui/lax/button";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, Suspense } from "react";

type TaskBackLink = { href: string; label: string };

const BID_BACK_LINK: TaskBackLink = { href: "/", label: "Back to lax bid" };

/**
 * Task pages whose way back is not lax bid's home, by path prefix (the most specific first). The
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
  if (!entry) return BID_BACK_LINK;
  return {
    href: resolveAuctionsReturnTarget(search.get(entry.returnParam), auctionsSite),
    label: BACK_TO_AUCTIONS_LABEL,
  };
}

function TaskHeaderBackLink({ link }: { link: TaskBackLink }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      asChild
      className="shrink-0 gap-1 px-2 in-data-[lax-density=client]:px-2 text-xs font-semibold text-on-surface-variant hover:text-on-surface"
    >
      <Link href={link.href} aria-label={link.label}>
        <ChevronLeft className="size-4 shrink-0" aria-hidden />
        <span className="hidden sm:inline">{link.label}</span>
      </Link>
    </Button>
  );
}

/** Reads the page's query, so it sits in its own boundary and the rest of the header stays static. */
function BackLink({ auctionsSite }: { auctionsSite: URL }) {
  const pathname = usePathname();
  const search = useSearchParams();
  return <TaskHeaderBackLink link={taskBackLinkFor(pathname, search, auctionsSite)} />;
}

export function TaskRouteHeader({
  auctionsSiteUrl,
  lockup,
}: {
  auctionsSiteUrl: string;
  /** The lax bid lockup, drawn by the server so its artwork stays out of the page script. */
  lockup: ReactNode;
}) {
  const pathname = usePathname();
  const auctionsSite = new URL(auctionsSiteUrl);

  if (pathname.startsWith("/onboarding/")) return null;
  // Until the query is read, the way back is the site's home (or lax bid's home).
  const fallback = (
    <TaskHeaderBackLink link={taskBackLinkFor(pathname, new URLSearchParams(), auctionsSite)} />
  );

  return (
    <header className="sticky top-0 z-[var(--z-site-chrome,50)] border-b border-border-hairline bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto grid h-14 max-w-6xl grid-cols-[1fr_minmax(0,12rem)_1fr] items-center gap-2 px-4 sm:grid-cols-[1fr_minmax(0,16rem)_1fr] sm:px-6">
        <div className="flex min-w-0 items-center gap-1 justify-self-start">
          {lockup}
          <Suspense fallback={fallback}>
            <BackLink auctionsSite={auctionsSite} />
          </Suspense>
        </div>
        <TaskRouteHeaderTitle />
      </div>
    </header>
  );
}
