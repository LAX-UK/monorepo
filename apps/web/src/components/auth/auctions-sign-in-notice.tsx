import { AuthLayout } from "@/components/auth/auth-layout";
import { TASK_PRIMARY_BUTTON } from "@/components/auth/primitives/task-primary-button";
import { AUCTIONS_NOTICES, type AuctionsNoticeKind } from "@/lib/auth/auctions-sign-in-notices";
import { Button } from "@auction/ui/components/button";
import Link from "next/link";

export const BACK_TO_AUCTIONS_LABEL = "Back to LAX Auctions";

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
    <main id="main-content">
      <AuthLayout chrome="task" framed={false} title={title} description={description}>
        <div className="flex flex-col gap-3">
          <Button asChild {...TASK_PRIMARY_BUTTON}>
            <Link href={primary.href}>{primary.label}</Link>
          </Button>
          {action ? (
            <Button asChild variant="outline" size={TASK_PRIMARY_BUTTON.size} className="w-full">
              <Link href={back.href}>{back.label}</Link>
            </Button>
          ) : null}
        </div>
      </AuthLayout>
    </main>
  );
}
