import {
  type EnquiryConfirmationVm,
  enquiryConfirmationLead,
} from "@/lib/enquiry/enquiry-confirmation.vm";
import { MarketingEnquiryConfirmation } from "@auction/marketing-ui";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";
import { type Ref, forwardRef } from "react";

export type ArtEnquiryConfirmationProps = {
  vm: EnquiryConfirmationVm;
  /** The address the form sent; the promise names it. */
  email: string | null;
  /** The stored enquiry's reference; null when the service did not return one. */
  reference: string | null;
  onClose: () => void;
};

/**
 * The sent state of both enquiry sheets: the promise, what happens next, the gallery's lines,
 * then tracking (signed in) or an account invitation (guest), and a way back to the page.
 */
export const ArtEnquiryConfirmation = forwardRef(function ArtEnquiryConfirmation(
  { vm, email, reference, onClose }: ArtEnquiryConfirmationProps,
  ref: Ref<HTMLOutputElement>,
) {
  const { followUp } = vm;
  return (
    <MarketingEnquiryConfirmation
      ref={ref}
      data-testid="art-enquiry-confirmation"
      title={vm.title}
      lead={enquiryConfirmationLead(email, reference)}
      reference={reference}
      steps={vm.steps}
      details={vm.details}
      actions={
        <>
          {followUp.kind === "account" ? (
            <p className="m-0 text-sm leading-6 text-on-surface-variant">{followUp.note}</p>
          ) : null}
          <ButtonLink
            Link={Link}
            variant="primary"
            size="lg"
            className="w-full"
            href={followUp.href}
          >
            {followUp.label}
          </ButtonLink>
          <Button variant="secondary" size="lg" className="w-full" type="button" onClick={onClose}>
            Continue browsing
          </Button>
        </>
      }
    />
  );
});
