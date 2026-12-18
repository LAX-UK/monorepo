import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";

export const ACCOUNT_NOT_CONFIRMED_MESSAGE =
  "We could not confirm your account. Sign out and send the enquiry as a guest, or try again.";

/** The shop API refused a signed-in sender whose account it could not confirm. */
export function isAccountNotConfirmed(status: number, body: unknown): boolean {
  return (
    status === 403 &&
    typeof body === "object" &&
    body !== null &&
    "code" in body &&
    body.code === SHOP_API_ERROR_CODES.ACCOUNT_NOT_CONFIRMED
  );
}
