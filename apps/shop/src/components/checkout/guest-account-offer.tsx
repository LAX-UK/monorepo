import { guestCreateAccountHref } from "@/lib/checkout/guest-order.vm";
import { ButtonLink } from "@auction/ui/lax/button-link";

/**
 * After a guest order: a lax account with the same email keeps every order in one place. The
 * order moves into the account once the email is confirmed there.
 */
export function GuestAccountOffer({ email, headingId }: { email: string; headingId: string }) {
  return (
    <section className="shop-order-panel shop-guest-offer" aria-labelledby={headingId}>
      <h2 id={headingId} className="shop-order-panel__title">
        Keep your orders in one place
      </h2>
      <p className="shop-order-panel__text">
        Create a lax account with <strong className="shop-guest-offer__email">{email}</strong>. Once
        you confirm the email, this order moves into your account with its progress and invoice.
      </p>
      <ButtonLink href={guestCreateAccountHref(email)} className="shop-guest-offer__action">
        Create account
      </ButtonLink>
    </section>
  );
}
