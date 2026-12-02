import { ACCOUNT_ROUTES } from "@/server/domain/account-settings.vm";
import { TextLink } from "@auction/ui/lax";

/**
 * Security's one quiet pointer to deleting the account, which Privacy holds. It is a link, not
 * a section, so the page does not offer the same step twice.
 */
export function DeleteAccountLink() {
  return (
    <p>
      <TextLink
        href={ACCOUNT_ROUTES.deleteAccountOnPrivacy}
        className="inline-flex min-h-11 items-center"
      >
        Delete your account
      </TextLink>
    </p>
  );
}
