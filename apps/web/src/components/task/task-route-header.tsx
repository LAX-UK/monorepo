"use client";

import { TaskRouteHeaderTitle } from "@/components/task/task-route-header-title";
import { BACK_TO_AUCTIONS_LABEL } from "@/lib/auth/auctions-sign-in-notices";
import { AUCTIONS_SIGN_IN_BID_PATH } from "@auction/identity-contracts/auctions-sign-in";
import { Button } from "@auction/ui/components/button";
import { cn } from "@auction/ui/lib/utils";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type TaskBackLink = { href: string; label: string };

const GALLERY_BACK_LINK: TaskBackLink = { href: "/", label: "Back to gallery" };

/**
 * Task pages whose way back is not the gallery, by path prefix. LAX Auctions sign-in is a
 * hand-off from the white-label site, so its way back is that site.
 */
const TASK_BACK_LINKS: ReadonlyArray<{ prefix: string; link: TaskBackLink }> = [
  {
    prefix: AUCTIONS_SIGN_IN_BID_PATH,
    link: { href: "https://auctions.lax.bid/", label: BACK_TO_AUCTIONS_LABEL },
  },
];

export function taskBackLinkFor(pathname: string): TaskBackLink {
  return (
    TASK_BACK_LINKS.find(({ prefix }) => pathname.startsWith(prefix))?.link ?? GALLERY_BACK_LINK
  );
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

export function TaskRouteHeader() {
  const pathname = usePathname();

  if (pathname.startsWith("/onboarding/")) return null;
  const link = taskBackLinkFor(pathname);

  return (
    <header className="sticky top-0 z-[var(--z-site-chrome,50)] border-b border-border-hairline bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto grid h-14 max-w-6xl grid-cols-[1fr_minmax(0,12rem)_1fr] items-center gap-2 px-4 sm:grid-cols-[1fr_minmax(0,16rem)_1fr] sm:px-6">
        <TaskHeaderBackLink className="justify-self-start" link={link} />
        <TaskRouteHeaderTitle />
        <TaskHeaderBackLink
          className="pointer-events-none invisible justify-self-end"
          hidden
          link={link}
        />
      </div>
    </header>
  );
}
