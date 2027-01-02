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
    {
      name: "bid-source-of-funds-approved",
      template: "source-of-funds-approved",
      vars: {
        userName: "Sam",
        settlementSummary: "Invoice INV-1042",
        dashboardUrl: "https://lax.bid/account",
        supportContactEmail: "support@lax.bid",
      },
    },
    {
      name: "bid-source-of-funds-buyer-notice",
      template: "source-of-funds-buyer-notice",
      vars: {
        userName: "Sam",
        settlementSummary: "Invoice INV-1042",
        supportContactEmail: "support@lax.bid",
      },
    },
    {
      name: "bid-source-of-funds-rejected",
      template: "source-of-funds-rejected",
      vars: {
        userName: "Sam",
        settlementSummary: "Invoice INV-1042",
        dashboardUrl: "https://lax.bid/account",
        supportContactEmail: "support@lax.bid",
      },
    },
    {
      name: "account-deletion-held",
      template: "account-deletion-held",
      vars: {
        userName: "Sam",
        title: "Your account is not deleted yet",
        basis: "We have to keep your account for now.",
        reasonsIntro: "What is holding it:",
        reasons: ["A payment is still open.", "A lot you won is waiting to be collected."],
        recheck: "We check again every week.",
        resolution: "Your account is deleted once these are settled.",
        cancelDeletionUrl: "https://account.lax.bid/privacy",
      },
    },
    {
      name: "account-deletion-requested",
      template: "account-deletion-requested",
      vars: {
        userName: "Sam",
        whenDisplay: "Thu 12 Nov, 04:49 GMT",
        deviceLabel: "Chrome on macOS",
        effectiveDateDisplay: "Thu 26 Nov",
        graceDays: 14,
        cancelDeletionUrl: "https://account.lax.bid/privacy",
        secureAccountUrl: "https://account.lax.bid/security",
      },
    },
    {
      name: "bid-collection-storage-charges",
      template: "collection-storage-charges",
      vars: {
        userName: "Sam",
        kind: "total",
        chargingOn: true,
        collectByLabel: "Tue 8 Dec",
        placeName: "lax gallery",
        address: "London",
        lots: ["Lot 12 · Harbour at Dusk", "Lot 18 · Steel chronograph"],
        lotTotals: ["£42.00 so far.", null],
        lotIds: ["1", "2"],
        bookUrl: "https://lax.bid/collections",
        storagePolicyUrl: "https://lax.bid/storage",
        contactEmail: "collections@lax.bid",
      },
    },
    {
      name: "bid-collection-collect-by",
      template: "collection-collect-by",
      vars: {
        userName: "Sam",
        when: "lead",
        collectByLabel: "Tue 8 Dec",
        placeName: "lax gallery",
        address: "London",
        lots: ["Lot 12 · Harbour at Dusk"],
        lotIds: ["1"],
        bookUrl: "https://lax.bid/collections",
        storagePolicyUrl: "https://lax.bid/storage",
        quoteUrl: "https://lax.bid/shipping",
        contactEmail: "collections@lax.bid",
      },
    },
    {
      name: "bid-enquiry-reply",
      template: "bid-enquiry-reply",
      vars: {
        reference: "E-1042",
        body: "We ship worldwide. See https://lax.bid/shipping for costs.",
        signatureName: "Grace",
        signatureTeam: "Client services",
        quotedText: "Do you ship abroad?",
        quotedAt: "2026-11-12T04:49:00.000Z",
        privacyUrl: "https://lax.bid/privacy",
        replyTo: "reply@lax.bid",
      },
    },
    {
      name: "bid-payment-invoice-no-address",
      template: "payment-invoice",
      vars: {
        userName: "Sam",
        viewer: "payer",
        invoiceNumber: "INV-1042",
        lot: {
          title: "Lot 12 · Harbour at Dusk",
          lines: [{ label: "Hammer", amount: "£1,200.00" }],
        },
        total: "£1,543.20",
        invoiceUrl: "https://lax.bid/invoices/1042",
        billTo: {
          kind: "individual",
          billToName: "Sam Taylor",
          addressLines: [],
          vatLine: null,
          addressIncomplete: true,
          poReference: null,
        },
        addBillingAddressUrl: "https://lax.bid/settings",
      },
    },
    {
      name: "bid-lot-closing-soon-several",
      template: "lot-closing-soon",
      vars: {
        userName: "Sam",
        lots: [
          {
            lotTitle: "Harbour at Dusk",
            lotUrl: "https://lax.bid/lots/harbour-at-dusk",
            currentBid: "£1,250.00",
            standing: "outbid",
            closesAt: { official: "Tue 19 Jan, 19:00 GMT", local: null },
          },
        ],
        moreCount: 2,
        unsubscribeUrl: "https://lax.bid/unsubscribe",
      },
    },
    {
      name: "bid-legal-entity-archived-quiet-button",
      template: "legal-entity-archived-notice",
      vars: {
        recipientFirstName: "Sam",
        entityName: "Harbour Gallery",
        legalEntityId: "00000000-0000-4000-8000-000000000002",
        dashboardUrl: "https://lax.bid/account",
        supportContactEmail: "support@lax.bid",
      },
    },
    {
      name: "account-suspended",
      template: "account-suspended",
      vars: { userName: "Sam", supportContactEmail: "support@lax.bid" },
    },
    {
      name: "account-exists",
      template: "account-exists",
      vars: {
        userName: "Sam",
        signInUrl: "https://account.lax.bid/sign-in",
        resetPasswordUrl: "https://account.lax.bid/forgot-password",
      },
    },
    {
      name: "bid-submission-rejected",
      template: "submission-rejected",
      vars: {
        userName: "Sam",
        submissionTitle: "Harbour at Dusk",
        submissionUrl: "https://lax.bid/submissions/1042",
        resubmitUrl: "https://lax.bid/sell",
        unsubscribeUrl: "https://lax.bid/unsubscribe",
        reasonSummary: "We could not confirm where the work came from.",
      },
    },
    {
      name: "bid-dispute-opened-notice",
      template: "dispute-opened-notice",
      vars: {
        recipientFirstName: "Sam",
        entityName: "Harbour Gallery",
        amount: "1,543.20",
        currency: "GBP",
        reason: "Item not received",
        dueBy: "Thu 26 Nov",
        needsAllocation: false,
        reviewUrl: "https://lax.bid/disputes/1042",
        supportContactEmail: "support@lax.bid",
      },
    },
    {
      name: "bid-marketing-enquiry-alert",
      template: "marketing-enquiry-alert",
      vars: {
        topicLabel: "Selling",
        name: "Sam Taylor",
        senderEmail: "sam.taylor@example.com",
        message: "I have a painting I would like to sell.",
        adminEnquiryUrl: "https://lax.bid/enquiries/1042",
      },
    },
  ];
}
