import { AuthLayout } from "@/components/auth/auth-layout";
import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import {
  AUCTIONS_NOTICES,
  type AuctionsNoticeKind,
  BACK_TO_AUCTIONS_LABEL,
} from "@/lib/auth/auctions-sign-in-notices";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { MAIN_ID } from "@auction/ui/lax/skip-link";
import Link from "next/link";

type NoticeAction = { href: string; label: string };

type AuctionsSignInNoticeProps = {
  kind: AuctionsNoticeKind;
  /** Where LAX Auctions lives; every refusal offers a way back to it. */
  backToAuctionsHref: string;
  /** What the person can do here instead. Without one, going back to LAX Auctions is the action. */
  action?: NoticeAction | undefined;
};

/**
 * A page that explains why LAX Auctions sign-in can't continue, with the problem as the heading.
 * The primary button is the one thing to do next; going back to LAX Auctions is always on the
 * page, as the main button when there is nothing else to do, otherwise as the second one. The
 * buttons sit on the page itself, with no box around them.
 */
export function AuctionsSignInNotice({
  kind,
  backToAuctionsHref,
  action,
}: AuctionsSignInNoticeProps) {
  const { title, description } = AUCTIONS_NOTICES[kind];
  const back = { href: backToAuctionsHref, label: BACK_TO_AUCTIONS_LABEL };
  const primary = action ?? back;
  return (
    <main id={MAIN_ID} tabIndex={-1}>
      <AuthLayout chrome="task" framed={false} title={title} description={description}>
        <div className="flex flex-col gap-3">
          <ButtonLink Link={Link} href={primary.href} {...TASK_PRIMARY_BUTTON}>
            {primary.label}
          </ButtonLink>
          {action ? (
            <ButtonLink
              Link={Link}
              href={back.href}
              variant="secondary"
              size={TASK_PRIMARY_BUTTON.size}
              className="w-full"
            >
              {back.label}
            </ButtonLink>
          ) : null}
        </div>
      </AuthLayout>
    </main>
  );
}
