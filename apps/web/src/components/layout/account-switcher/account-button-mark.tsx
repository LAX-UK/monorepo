import type { SessionUser } from "@/lib/data/contracts";
import type { AccountButtonView } from "@/lib/navigation/account-button.vm";
import type { MarketingHeaderTone } from "@auction/marketing-ui/header/header-chrome-tone";
import { LaxAvatar } from "@auction/marketing-ui/lax-avatar";
import { AccountTile } from "./account-tile";

type Props = {
  view: AccountButtonView;
  user: Pick<SessionUser, "name" | "email" | "image">;
  /** The header sits on a dark hero. */
  tone?: MarketingHeaderTone;
};

/**
 * What the account button draws for the account in use: an organisation as its square tile with
 * the person's initials as a badge, the person's own account as their round avatar. The phone
 * and desktop buttons share it, so round is a person and square an organisation in both.
 */
export function AccountButtonMark({ view, user, tone = "on-light" }: Props) {
  // The badge hangs 10px off the tile's right and 6px below it, so it stays inside the 44px bar and clear of the initials; the right margin (10px)
  // keeps that overhang inside the button, so it never reaches the control beside it.
  if (view.kind === "organisation") {
    return (
      <span className="relative mr-2.5 inline-flex">
        <AccountTile account={{ kind: "organisation", initials: view.tileInitials }} />
        <span
          aria-hidden
          className="absolute -right-2.5 -bottom-1.5 inline-flex size-5 items-center justify-center rounded-full bg-lax-neutral-bg font-lax text-lax-12 leading-none font-semibold tracking-tight text-lax-fg ring-2 ring-lax-page"
        >
          {view.badgeInitials}
        </span>
      </span>
    );
  }
  return (
    <LaxAvatar
      person={{
        displayName: user.name,
        email: user.email,
        ...(user.image ? { avatarUrl: user.image } : {}),
      }}
      tone={tone}
    />
  );
}
