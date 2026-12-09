import { AccountSection } from "@/components/account-ui";
import type { DevicesSectionVm } from "@/server/domain/account-devices-section.vm";
import { ButtonLink, Notice } from "@auction/ui/lax";
import { SignedInDevicesList } from "./signed-in-devices-list.client";

type SignedInDevicesSectionProps = {
  section: DevicesSectionVm;
  /** The page this section sits on: where to return after signing in again, and where to retry. */
  pagePath: string;
  reauthHref: string;
  /** Where a sign-out reaches, e.g. "LAX Account and LAX Bid". */
  signedOutOf: string;
};

/** "Where you're signed in": the list, or a plain-language reason it cannot be shown. */
export function SignedInDevicesSection({
  section,
  pagePath,
  reauthHref,
  signedOutOf,
}: SignedInDevicesSectionProps) {
  return (
    <AccountSection
      id="signed-in-devices"
      title="Where you're signed in"
      description="Each browser or device signed in to your LAX Account. Sign out any you don't recognise, then change your password."
    >
      {section.status === "list" ? (
        <SignedInDevicesList
          sessions={section.sessions}
          returnTo={pagePath}
          signedOutOf={signedOutOf}
        />
      ) : section.status === "reauth_required" ? (
        <Notice
          tone="warning"
          titleAs="h3"
          title="Sign in again to see your devices"
          actions={
            <ButtonLink href={reauthHref} variant="primary">
              Sign in again
            </ButtonLink>
          }
        >
          Your sign-in has ended, so we can't list the devices on your account.
        </Notice>
      ) : (
        <Notice
          tone="danger"
          alert
          titleAs="h3"
          title="We can't show your devices right now"
          actions={
            <ButtonLink href={pagePath} variant="secondary">
              Try again
            </ButtonLink>
          }
        >
          This is a temporary problem on our side and nothing has changed.
        </Notice>
      )}
    </AccountSection>
  );
}
