import { AUCTIONS_PLATFORM_TEXT_MAX } from "@auction/identity-contracts/auctions-sign-in";

/** The label of every way back to LAX Auctions: the notice pages and the task header use this one. */
export const BACK_TO_AUCTIONS_LABEL = "Back to LAX Auctions";

/** What the person can do on the page besides going back to LAX Auctions. */
type NoticeActionKind = "contact" | "use_another_account" | "try_again";

export type AuctionsNoticeKind =
  | "staff"
  | "account_deleting"
  | "account_unusable"
  | "email_unusable"
  | "invalid_link"
  | "service_unavailable"
  | "sign_out_failed";

type NoticeCopy = {
  /** The problem, in the person's words. */
  title: string;
  description: string;
  /** Absent when going back to LAX Auctions is the only thing to do. */
  action?: { kind: NoticeActionKind; label: string };
};

const OUR_SIDE =
  "This is a problem on our side. Wait a minute, then try again. If it keeps happening, contact us.";
const TRY_AGAIN = { kind: "try_again", label: "Try again" } as const;
const CONTACT = { kind: "contact", label: "Contact us" } as const;

/** Every refusal page's words, in one place: the heading names the problem, one next step. */
export const AUCTIONS_NOTICES: Readonly<Record<AuctionsNoticeKind, NoticeCopy>> = {
  staff: {
    title: "Staff accounts can't bid on LAX Auctions",
    description:
      "You're signed in with a staff account. To bid, sign in with a personal LAX account.",
    action: { kind: "use_another_account", label: "Use another account" },
  },
  account_deleting: {
    title: "Your account is being deleted",
    description:
      "It can't be used on LAX Auctions while it's being deleted. If you didn't ask for this, contact us.",
    action: CONTACT,
  },
  account_unusable: {
    title: "This account can't be used on LAX Auctions",
    description: "If you didn't expect this, contact us.",
    action: CONTACT,
  },
  email_unusable: {
    title: "Your email is too long for LAX Auctions",
    description: `LAX Auctions accepts email addresses of up to ${AUCTIONS_PLATFORM_TEXT_MAX} characters. Contact us and we'll help you bid.`,
    action: CONTACT,
  },
  invalid_link: {
    title: "This sign-in link isn't valid",
    description: "Go back to LAX Auctions and choose Sign in again.",
  },
  service_unavailable: {
    title: "We can't sign you in to LAX Auctions right now",
    description: OUR_SIDE,
    action: TRY_AGAIN,
  },
  sign_out_failed: {
    title: "We couldn't sign you out",
    description: OUR_SIDE,
    action: TRY_AGAIN,
  },
};

/** Where each kind of action goes. A kind without a target here has no action on the page. */
export type NoticeTargets = Partial<Record<NoticeActionKind, string>>;

export function resolveNoticeAction(
  kind: AuctionsNoticeKind,
  targets: NoticeTargets,
): { href: string; label: string } | undefined {
  const action = AUCTIONS_NOTICES[kind].action;
  const href = action ? targets[action.kind] : undefined;
  return action && href ? { href, label: action.label } : undefined;
}
