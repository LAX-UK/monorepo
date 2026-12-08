import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArtistAvatarFrame } from "./artist-avatar-frame.js";

export type MarketingFollowRowProps = {
  name: string;
  href: string;
  /** Round portrait frame content; the hatch with initials is shown when omitted. */
  avatar?: ReactNode;
  /** Nationality and years, or any short descriptor under the name. */
  caption?: string | null;
  /** Trailing control, typically the Following toggle. */
  action?: ReactNode;
  className?: string;
};

/** One followed artist on a single line: avatar, linked name, caption and an action (Figma 867:15613). */
export function MarketingFollowRow({
  name,
  href,
  avatar,
  caption,
  action,
  className,
}: MarketingFollowRowProps) {
  return (
    <div
      className={cn(
        "flex items-center gap-4 border-b border-border-hairline py-4 last:border-b-0",
        className,
      )}
    >
      <ArtistAvatarFrame name={name} portrait={avatar} className="size-14 md:size-16" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Link
          href={href}
          className={cn(
            "w-fit max-w-full truncate rounded-sm font-headline text-base font-medium text-on-surface hover:underline md:text-xl",
            FOCUS_RING,
          )}
        >
          {name}
        </Link>
        {caption ? (
          <p className="truncate text-sm text-on-surface-variant md:text-base">{caption}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
