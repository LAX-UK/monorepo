/**
 * Required and recommended properties per schema.org type, as Google's rich-result docs list
 * them. Plain data: no imports, so the CI script can load it without the app's path aliases.
 * A missing `required` property fails the check; a missing `recommended` one only warns.
 */
export type TypeRule = {
  /** Public Google documentation the rule is taken from. */
  docs: string;
  required: readonly string[];
  recommended: readonly string[];
  /** At least one of these must be present, or the check warns (Google lists them as "one of"). */
  oneOfRecommended?: readonly string[];
  /** Recommended properties are only reported when this type is a page's own entity, not a nested reference. */
  recommendedAtTopOnly?: boolean;
  /** Properties that must be absolute http(s) URLs when present. */
  urlProps?: readonly string[];
  /** Properties that must be ISO 8601 dates or date-times when present. */
  dateProps?: readonly string[];
};

export const TYPE_RULES: Readonly<Record<string, TypeRule>> = {
  // https://developers.google.com/search/docs/appearance/structured-data/event
  Event: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/event",
    required: ["name", "startDate", "location"],
    recommended: [
      "description",
      "endDate",
      "eventAttendanceMode",
      "eventStatus",
      "image",
      "organizer",
      "url",
    ],
    urlProps: ["url"],
    dateProps: ["startDate", "endDate"],
  },
  // Event.location for an on-site or hybrid sale (same Event page).
  Place: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/event",
    required: ["address"],
    recommended: ["name"],
    urlProps: ["url"],
  },
  PostalAddress: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/event",
    required: [],
    recommended: ["streetAddress", "addressLocality", "postalCode", "addressCountry"],
  },
  // Event.location for an online sale (same Event page).
  VirtualLocation: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/event",
    required: ["url"],
    recommended: [],
    urlProps: ["url"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/product-snippet
  // Google wants one of offers / review / aggregateRating. A lot that has closed on ATG carries
  // no offer on purpose (an offer with no price is invalid), so that is a warning, not a failure.
  Product: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/product-snippet",
    required: ["name"],
    recommended: ["description", "image"],
    oneOfRecommended: ["offers", "review", "aggregateRating"],
    urlProps: ["url"],
  },
  Offer: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/product-snippet",
    required: ["price", "priceCurrency"],
    recommended: ["availability", "url", "priceValidUntil"],
    urlProps: ["url"],
    dateProps: ["priceValidUntil"],
  },
  Brand: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/product-snippet",
    recommendedAtTopOnly: true,
    required: ["name"],
    recommended: ["url", "image", "sameAs"],
    urlProps: ["url", "image"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/carousel
  ItemList: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/carousel",
    required: ["itemListElement"],
    recommended: [],
  },
  // A ListItem inside an ItemList: position, and the item itself or its url.
  ListItem: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/carousel",
    required: ["position"],
    recommended: [],
    oneOfRecommended: ["item", "url"],
    urlProps: ["url"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/breadcrumb
  BreadcrumbList: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/breadcrumb",
    required: ["itemListElement"],
    recommended: [],
  },
  // A ListItem inside a BreadcrumbList: position and name; item (the url) is recommended.
  "BreadcrumbList>ListItem": {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/breadcrumb",
    required: ["position", "name"],
    recommended: ["item"],
    urlProps: ["item"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/organization
  Organization: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/organization",
    recommendedAtTopOnly: true,
    required: ["name"],
    recommended: ["url", "logo", "address", "contactPoint", "description"],
    urlProps: ["url", "logo"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/local-business
  LocalBusiness: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/local-business",
    required: ["name", "address"],
    recommended: ["url", "telephone", "openingHoursSpecification", "image"],
    urlProps: ["url"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/sitelinks-searchbox
  WebSite: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/website",
    required: ["name", "url"],
    recommended: ["potentialAction"],
    urlProps: ["url"],
  },
  // No Google feature for a plain WebPage; schema.org's basics are held to a warning.
  // https://schema.org/WebPage
  WebPage: {
    docs: "https://schema.org/WebPage",
    required: ["url", "name"],
    recommended: ["description", "breadcrumb"],
    urlProps: ["url"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/profile-page
  Person: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/profile-page",
    recommendedAtTopOnly: true,
    required: ["name"],
    recommended: ["url", "image", "sameAs", "description"],
    urlProps: ["url", "image"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/video
  VideoObject: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/video",
    required: ["name", "thumbnailUrl", "uploadDate"],
    recommended: ["description", "contentUrl", "embedUrl"],
    urlProps: ["thumbnailUrl", "contentUrl", "embedUrl"],
    dateProps: ["uploadDate"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/image-license-metadata
  ImageObject: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/image-license-metadata",
    required: ["contentUrl"],
    recommended: ["name"],
    urlProps: ["contentUrl"],
  },
  // https://schema.org/ImageGallery
  ImageGallery: {
    docs: "https://schema.org/ImageGallery",
    required: ["name"],
    recommended: ["url", "associatedMedia"],
    urlProps: ["url"],
  },
  // https://developers.google.com/search/docs/appearance/structured-data/faqpage
  FAQPage: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/faqpage",
    required: ["mainEntity"],
    recommended: [],
  },
  Question: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/faqpage",
    required: ["name", "acceptedAnswer"],
    recommended: [],
  },
  Answer: {
    docs: "https://developers.google.com/search/docs/appearance/structured-data/faqpage",
    required: ["text"],
    recommended: [],
  },
};

/** Types that inherit another type's rule (schema.org subtypes the builders emit). */
export const TYPE_ALIASES: Readonly<Record<string, string>> = {
  VisualArtist: "Person",
  Store: "LocalBusiness",
  AutoDealer: "LocalBusiness",
  ArtGallery: "LocalBusiness",
};
