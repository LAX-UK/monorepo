import { hopUrl } from "@/lib/navigation/hop-href";
import type { OrganisationRecoveryView } from "@/lib/organisations/organisation-recovery.vm";
import { LAX_MESSAGE_LABEL } from "@/lib/presenters/organisation-state/organisation-recovery-copy";
import type { OrganisationBannerView } from "@/lib/presenters/organisation-state/organisation-state-copy";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Notice, type NoticeTone } from "@auction/ui/lax/notice";
import Link from "next/link";
import { AccountSwitchLink } from "./account-switch-link";

/** The kit tone per kind; the notice's icon gives each a shape, so colour is never alone. */
const KIND_TONE: Record<OrganisationBannerView["kind"], NoticeTone> = {
  info: "info",
  attention: "warning",
  blocked: "warning",
};

/** The buttons are 44px tall on phones and the kit's control height from `sm` up. */
const BUTTON_SIZE = "h-11 sm:h-lax-control-md";

/**
 * The organisation's state as one line on Home and the Organisation page, with LAX's message when
 * it wrote one, and at most one way on plus, when the person can, a way to keep buying as
 * themselves. It is part of the page, not news, so it is not announced as an alert.
 */
export function OrganisationStateBanner({
  banner,
  personal = null,
}: {
  banner: OrganisationBannerView;
  /** From the recovery: keeps the person bidding in their own name. */
  personal?: OrganisationRecoveryView["personal"];
}) {
  const hasButtons = banner.action !== null || personal !== null;
  return (
    <Notice
      tone={KIND_TONE[banner.kind]}
      title={
        <>
          <strong className="font-semibold">{banner.title}</strong> {banner.line}
        </>
      }
      data-testid="organisation-state-banner"
      data-kind={banner.kind}
      actions={
        hasButtons ? (
          <div className="flex flex-col gap-2 self-stretch sm:flex-row sm:self-center">
            {banner.action ? (
              <ButtonLink
                size="sm"
                variant="secondary"
                className={BUTTON_SIZE}
                href={banner.action.href}
                {...(banner.action.kind === "contact" ? {} : { Link })}
              >
                {banner.action.label}
              </ButtonLink>
            ) : null}
            {personal ? (
              <ButtonLink
                size="sm"
                variant="secondary"
                className={BUTTON_SIZE}
                href={hopUrl(personal.href)}
                Link={AccountSwitchLink}
              >
                {personal.label}
              </ButtonLink>
            ) : null}
          </div>
        ) : undefined
      }
    >
      {banner.message ? (
        <p className="break-words" data-testid="organisation-state-message">
          <span className="font-semibold">{LAX_MESSAGE_LABEL}:</span> {banner.message}
        </p>
      ) : null}
    </Notice>
  );
}
