import {
  SITE_BUSINESS_ADDRESS,
  SITE_BUSINESS_HOURS_LABEL,
  SITE_CONTACT_EMAIL,
  SITE_TELEPHONE_DISPLAY,
  SITE_TELEPHONE_HREF,
} from "@auction/branding";
import {
  type MarketingGalleryContact,
  marketingGalleryContactDetails,
} from "@auction/marketing-ui/marketing-gallery-contact-details";
import type { MarketingGalleryTeamDetail } from "@auction/marketing-ui/marketing-gallery-team-band";

/** How collectors reach lax bid's client services, in the shape the shared team band lists. */
export const BID_GALLERY_CONTACT: MarketingGalleryContact = {
  streetLine: SITE_BUSINESS_ADDRESS.streetAddress,
  city: SITE_BUSINESS_ADDRESS.addressLocality,
  postcode: SITE_BUSINESS_ADDRESS.postalCode,
  phone: SITE_TELEPHONE_DISPLAY,
  phoneHref: `tel:${SITE_TELEPHONE_HREF}`,
  email: SITE_CONTACT_EMAIL,
  openingHours: SITE_BUSINESS_HOURS_LABEL,
};

/** Phone, email, address and hours, in the order every product lists them. */
export function bidGalleryDetails(): MarketingGalleryTeamDetail[] {
  return marketingGalleryContactDetails(BID_GALLERY_CONTACT);
}
