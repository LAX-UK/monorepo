# SH1: checkout error summary on the kit

Captured from the real `/checkout` route of a local dev build of lax shop, against a fixture
backend (a sample buyer, one sample print, example addresses; no real data). Viewport shots at
1440 x 900 and 375 x 812, device scale 1, reduced motion, light and dark. The Next.js dev badge is
hidden. The payment provider's own page is not part of this form.

Each shot is `<name>-<width>-<theme>.png`.

- `empty-form`: signed-in buyer, UK delivery, new address, before any submit.
- `new-address-summary`: "Continue to secure payment" with every field empty. Five fields can
  error, so the summary takes focus and lists each one; the same messages show under the fields.
- `guest-collection`: a guest who collects in person, after a failed submit. Only Full name can
  error, so there is no summary: focus is on the Full name input, which shows its inline error.
- `saved-address-phone`: a saved UK address and no phone. Exactly two fields can error (the saved
  address and the phone), so the summary shows, here with the one that failed.
- `quote-server-errors`: delivery outside the UK; the shop API names a postal code and a phone
  problem, listed in the summary and against each field.
- `payment-notice`: valid UK details, and payment could not start: the "Payment could not start"
  notice beside the pay button, with everything typed kept.

The success hand-off (a valid submit going on to the payment provider's page) is not captured:
it leaves the site, so there is nothing of the form to show once it happens.
