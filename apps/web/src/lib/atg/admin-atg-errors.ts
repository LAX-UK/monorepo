/** Plain-English messages for ATG admin API error codes. */
const ATG_ADMIN_ERROR_MESSAGES: Record<string, string> = {
  atg_disabled: "ATG sync is turned off in this environment.",
  atg_closed: "The ATG auction is closed and can no longer change.",
  not_linked: "Push this sale to ATG before using that action.",
  sale_cancelled: "Cancelled sales cannot be pushed to ATG.",
  sale_on_lax:
    "This sale is published on lax.bid. Unpublish it on the sale overview before pushing to ATG.",
  sale_not_found: "Sale not found.",
  lot_not_linked: "That lot is not linked to ATG.",
  public_confirmation_required:
    "Confirm that this sale may be listed publicly on the White Label and The Saleroom.",
  atg_settings_locked: "Those ATG settings can no longer change. Reload the page.",
  invalid_white_label_url: "Enter a page on the LAX Auctions site, starting with https://.",
  queue_unavailable: "The ATG queue is unavailable. Try again in a moment.",
  atg_action_failed: "The ATG action could not be completed.",
  invalid_response: "Unexpected response from the server.",
};

export function humanizeAtgAdminError(code: string | undefined, fallback: string): string {
  if (!code) return fallback;
  return ATG_ADMIN_ERROR_MESSAGES[code] ?? fallback;
}
