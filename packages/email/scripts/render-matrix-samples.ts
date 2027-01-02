import type { TemplateName, TemplateVarsByName } from "../src/types.js";

type Sample = {
  [T in TemplateName]: { name: string; template: T; vars: TemplateVarsByName[T] };
}[TemplateName];

const securityNotice = {
  userName: "Sam",
  whenDisplay: "Thu 12 Nov, 04:49 GMT",
  deviceLabel: "Chrome on macOS",
  secureAccountUrl: "https://account.lax.bid/security",
};

/**
 * One email per product and shared component. All names, addresses and amounts are made up.
 * `coverImageUrl` is served by the script from a picture in the repository.
 */
export function samples(coverImageUrl: string): Sample[] {
  return [
    {
      name: "bid-partner-closing-today",
      template: "partner-closing-today",
      vars: {
        userName: "Sam",
        closingDay: "today",
        saleTitle: "Winter paintings",
        saleUrl: "https://lax.bid/sales/winter-paintings",
        partnerSaleUrl: "https://auctions.lax.bid/auctions/1/a",
        ukTime: "19:00",
        closesFrom: { official: "Tue 19 Jan, 19:00 GMT", local: "Wed 20 Jan, 06:00 in Sydney" },
        zoneNote: { city: "Sydney", changeUrl: "https://account.lax.bid/profile" },
        lots: [
          {
            lotTitle: "Harbour at Dusk",
            lotNumber: 12,
            lotUrl: "https://lax.bid/lots/harbour-at-dusk",
            imageUrl: coverImageUrl,
            priceLine: "Estimate £2,000 to £3,000",
          },
        ],
        unsubscribeUrl: "https://lax.bid/unsubscribe",
        manageUrl: "https://lax.bid/settings",
      },
    },
    {
      name: "shop-order-receipt",
      template: "shop-order-receipt",
      vars: {
        orderId: "00000000-0000-4000-8000-000000000001",
        orderReference: "LS-10482",
        totalAmount: "£480.00",
        vatAmount: "£80.00",
        orderUrl: "https://shop.lax.art/orders/LS-10482",
        lineSummary: "Tidal Forms, print, edition 4 of 10\nFraming: black oak",
        guest: false,
      },
    },
    {
      name: "art-artist-application-received",
      template: "art-artist-application-received",
      vars: {
        artistName: "Sam",
        reference: "ART-2026-00418",
        replyWeeks: 4,
        applicationUrl: "https://lax.art/apply/status",
      },
    },
    { name: "account-2fa-enabled", template: "2fa-enabled", vars: securityNotice },
    {
      name: "account-email-changed-long-values",
      template: "email-changed",
      vars: {
        ...securityNotice,
        previousEmail: "alexandra.featherstonehaugh-montgomery@example.com",
        newEmail: "a.featherstonehaughmontgomerycollection@example.co.uk",
        recipient: "previous",
      },
    },
    {
      name: "account-verify-email",
      template: "verify-email",
      vars: { userName: "Sam", verificationUrl: "https://account.lax.bid/verify" },
    },
    {
      name: "bid-alert-digest",
      template: "alert-digest",
      vars: {
        subject: "New for your alerts",
        product: "bid",
        dateLabel: "Thu 12 Nov",
        title: "New for your alerts",
        groups: [
          {
            heading: "Paintings",
            total: 4,
            subgroups: [
              {
                label: "Harbour scenes",
                criteria: "Paintings under £5,000",
                items: [
                  {
                    title: "Harbour at Dusk",
                    url: "https://lax.bid/lots/harbour-at-dusk",
                    imageUrl: coverImageUrl,
                    subtitle: "Estimate £2,000 to £3,000",
                  },
                ],
              },
            ],
            more: { label: "See all new paintings", url: "https://lax.bid/lots" },
          },
          {
            heading: "Watches",
            total: 1,
            subgroups: [
              {
                items: [
                  {
                    title: "Steel chronograph",
                    url: "https://lax.bid/lots/steel-chronograph",
                    detail: "Estimate £800 to £1,200",
                  },
                ],
              },
            ],
          },
        ],
        reason: "You get this because you follow these alerts.",
        manageUrl: "https://lax.bid/settings",
        unsubscribeUrl: "https://lax.bid/unsubscribe",
        listUnsubscribeUrl: "https://lax.bid/unsubscribe",
        stopLabel: "Stop these alerts",
      },
    },
    {
      name: "bid-source-of-funds-documents-requested",
      template: "source-of-funds-documents-requested",
      vars: {
        userName: "Sam",
        settlementSummary: "Invoice INV-1042",
        uploadUrl: "https://lax.bid/documents",
        documentTypes: ["Bank statement", "Proof of sale"],
        requestNote: "Three months is enough.",
        supportContactEmail: "support@lax.bid",
      },
    },
  ];
}
