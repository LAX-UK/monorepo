"use client";

import { cn } from "@auction/ui";
import { useImageFailed } from "@auction/ui/hooks/use-image-failed";
import type { MarketingHeaderTone } from "./header/header-chrome-tone.js";

export type LaxAvatarPerson = {
  displayName: string;
  email: string;
  /** Optional photo; initials are drawn when absent. */
  avatarUrl?: string;
};

export type LaxAvatarSize = "sm" | "md";

const SIZE: Record<LaxAvatarSize, string> = {
  /** A phone bottom bar's tab icon. */
  sm: "size-6",
  /** A header's account button. */
  md: "size-8",
};

const TONE: Record<MarketingHeaderTone, string> = {
  "on-light": "bg-lax-neutral-bg text-on-surface ring-border-hairline",
  "on-dark": "bg-hero-foreground/15 text-hero-foreground ring-hero-foreground/25",
};

/** Up to two initials: the first and last word of the name, else the email, else "?". */
export function laxAvatarInitials(displayName: string, email: string): string {
  const source = displayName.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}

/**
 * The signed-in person's avatar, the same in every header and phone bar: their photo, or their
 * initials in Outfit 12/16 medium on a round neutral chip with a hairline ring. Decorative: the
 * control around it carries the name.
 */
export function LaxAvatar({
  person,
  size = "md",
  tone = "on-light",
  className,
}: {
  person: LaxAvatarPerson;
  size?: LaxAvatarSize;
  tone?: MarketingHeaderTone;
  className?: string;
}) {
  // People are initials, never the hatch: a photo that cannot load falls back to them.
  const photo = useImageFailed(person.avatarUrl);
  return (
    <span
      aria-hidden
      data-slot="lax-avatar"
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-full font-label text-xs leading-4 font-medium ring-1 ring-inset",
        SIZE[size],
        TONE[tone],
        className,
      )}
    >
      {person.avatarUrl && !photo.failed ? (
        <img
          ref={photo.ref}
          src={person.avatarUrl}
          alt=""
          className="size-full object-cover"
          onError={photo.onError}
        />
      ) : (
        laxAvatarInitials(person.displayName, person.email)
      )}
    </span>
  );
}
