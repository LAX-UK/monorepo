import { describe, expect, it } from "vitest";
import { testAtgConfig, testLot, testSale } from "./__fixtures__/atg-snapshots.js";
import { ATG_AUCTION_FEES } from "./atg-fees.js";
import {
  AtgMappingError,
  bidLockedFieldsHash,
  gapImageName,
  mapLotToLotFields,
  mapSaleToAuctionFields,
  payloadHash,
  resolveLotImageUrls,
} from "./atg-mappers.js";

describe("mapSaleToAuctionFields", () => {
  it("always sends ATG's server-required fields", () => {
    const fields = mapSaleToAuctionFields(testSale(), testAtgConfig);

    expect(fields).toMatchObject({
      Title: "Autumn Contemporary",
      ClientId: "client-1",
      AuctionListings: [
        {
          PlatformCode: "LAX",
          AuctionTypeAndListing: "Timed",
          CategoryName: "Fine Art",
          Private: true,
        },
      ],
      TimezoneId: "GMT Standard Time",
      Currency: "GBP",
      CountryCode: "UK",
      IncrementSetId: "inc-1",
      ClientsAuctionId: "sale-1",
      BuyersPremium: 25,
      BuyersPremiumVatRate: 0.2,
      InternetSurchargeRate: 3,
      InternetSurchargeVatRate: 0.2,
      TimedStart: "2026-10-20T10:00:00.000Z",
      TimedFirstLotEnds: "2026-11-01T18:00:00.000Z",
      Address1: "1 Gallery Road",
      TownCity: "London",
      Postcode: "W1 1AA",
      ImportantInformation: "Viewing by appointment.",
      Terms: "Standard terms apply.",
    });
    expect(fields).not.toHaveProperty("Address2");
    expect(fields).not.toHaveProperty("SaleDates");
  });

  it("uses the sale's own auction type and omits timed-only fields for live auctions", () => {
    const fields = mapSaleToAuctionFields(
      testSale({ atgSettings: { auctionType: "Live", distribution: "private_test" } }),
      testAtgConfig,
    );

    expect(fields.AuctionListings[0]?.AuctionTypeAndListing).toBe("Live");
    expect(fields.TimedStart).toBeUndefined();
    expect(fields.TimedFirstLotEnds).toBeUndefined();
    expect(fields.SaleDates).toEqual([
      { Starts: "2026-10-20T10:00:00.000Z", Ends: "2026-11-01T18:00:00.000Z" },
    ]);
  });

  it("lists only public-marketplace sales publicly", () => {
    const listing = (distribution: "private_test" | "public_marketplace") =>
      mapSaleToAuctionFields(
        testSale({ atgSettings: { auctionType: "Timed", distribution } }),
        testAtgConfig,
      ).AuctionListings[0]?.Private;

    expect(listing("private_test")).toBe(true);
    expect(listing("public_marketplace")).toBe(false);
  });

  it("sends ATG's charges for the sale's auction type", () => {
    const live = mapSaleToAuctionFields(
      testSale({ atgSettings: { auctionType: "Live", distribution: "private_test" } }),
      testAtgConfig,
    );

    expect(live).toMatchObject({
      BuyersPremiumVatRate: 0.2,
      InternetSurchargeRate: 5,
      InternetSurchargeVatRate: 0.2,
    });
  });

  it("refuses a sale whose auction type has no confirmed internet surcharge", () => {
    const config = {
      ...testAtgConfig,
      fees: { ...testAtgConfig.fees, internetSurchargeRate: { Timed: 3, Live: null } },
    };

    expect(() =>
      mapSaleToAuctionFields(
        testSale({ atgSettings: { auctionType: "Live", distribution: "private_test" } }),
        config,
      ),
    ).toThrow(
      new AtgMappingError(
        "ATG has not confirmed its internet surcharge for live auctions. Ask ATG Seller Support before sending this sale.",
      ),
    );
  });

  it("uses ATG's confirmed charges in production: 20% VAT on the premium, 3% timed surcharge plus 20% VAT", () => {
    const fields = mapSaleToAuctionFields(testSale(), { ...testAtgConfig, fees: ATG_AUCTION_FEES });

    expect(fields).toMatchObject({
      BuyersPremium: 25,
      BuyersPremiumVatRate: 0.2,
      InternetSurchargeRate: 3,
      InternetSurchargeVatRate: 0.2,
    });
  });

  it("sends VAT as GAP's multiplier so a 25% premium totals ATG's 33.6%", () => {
    const fields = mapSaleToAuctionFields(testSale(), { ...testAtgConfig, fees: ATG_AUCTION_FEES });
    const premium = fields.BuyersPremium ?? 0;
    const surcharge = fields.InternetSurchargeRate ?? 0;
    const total =
      premium +
      premium * (fields.BuyersPremiumVatRate ?? 0) +
      surcharge +
      surcharge * (fields.InternetSurchargeVatRate ?? 0);

    expect(total).toBeCloseTo(33.6, 10);
  });

  it("refuses live sales with the production charges until ATG gives a live surcharge", () => {
    expect(() =>
      mapSaleToAuctionFields(
        testSale({ atgSettings: { auctionType: "Live", distribution: "private_test" } }),
        { ...testAtgConfig, fees: ATG_AUCTION_FEES },
      ),
    ).toThrow(AtgMappingError);
  });

  it("converts fractional premium rates to percentages without float noise", () => {
    const fields = mapSaleToAuctionFields(testSale({ buyerPremiumRate: "0.2875" }), testAtgConfig);
    expect(fields.BuyersPremium).toBe(28.75);
  });

  it("sends LAX's own address for a sale without a venue, as online sales have none", () => {
    const fields = mapSaleToAuctionFields(
      testSale({
        locationAddressLine1: null,
        locationAddressLine2: null,
        locationCity: null,
        locationPostcode: null,
        locationCountry: "United Kingdom",
      }),
      testAtgConfig,
    );

    expect(fields).toMatchObject({
      Address1: "1 House Street",
      TownCity: "London",
      Postcode: "W1 9ZZ",
      Country: "United Kingdom",
    });
  });

  it.each([["locationCity"], ["locationPostcode"], ["locationCountry"]] as const)(
    "refuses a venue with a street but no %s",
    (field) => {
      expect(() => mapSaleToAuctionFields(testSale({ [field]: "  " }), testAtgConfig)).toThrow(
        AtgMappingError,
      );
    },
  );

  it("requires one flat buyer's premium", () => {
    expect(() =>
      mapSaleToAuctionFields(
        testSale({ buyerPremiumTiers: [{ hammerThresholdMinor: 100_000, rate: "0.2000" }] }),
        testAtgConfig,
      ),
    ).toThrow(/single flat buyer's premium/);
  });
});

describe("mapLotToLotFields", () => {
  it("copies the auction's charges onto the lot", () => {
    const fields = mapLotToLotFields(testLot(), testSale(), 1, testAtgConfig);

    expect(fields).toMatchObject({
      BuyersPremiumVatRate: 0.2,
      InternetSurchargePercent: 3,
      InternetSurchargeVatRate: 0.2,
    });
  });

  it("maps catalogue data with artist, medium and dimensions in the description", () => {
    const fields = mapLotToLotFields(testLot(), testSale(), 4, testAtgConfig);

    expect(fields).toEqual({
      LotNumber: "1",
      Title: "Untitled (Blue)",
      LongDescription:
        "Jane Painter\nUntitled (Blue)\nOil on canvas\n60 x 50 cm\n\nSigned lower right.",
      CategoryName: "Fine Art",
      Quantity: 1,
      SequenceNumber: 4,
      LowEstimate: 800,
      HighEstimate: 1200,
      OpeningPrice: 500,
      Reserve: 800,
      EndTimeUtc: "2026-11-01T18:00:00.000Z",
      BuyersPremiumVatRate: 0.2,
      InternetSurchargePercent: 3,
      InternetSurchargeVatRate: 0.2,
    });
  });

  it("prefixes the artist in the title when configured and enforces the 100-char limit", () => {
    const fields = mapLotToLotFields(testLot({ title: "x".repeat(120) }), testSale(), 1, {
      ...testAtgConfig,
      artistPlacement: "title_prefix",
    });

    expect(fields.Title).toHaveLength(100);
    expect(fields.Title.startsWith("Jane Painter - x")).toBe(true);
    expect(fields.Title.endsWith("…")).toBe(true);
    expect(fields.LongDescription.startsWith("x")).toBe(true);
  });

  it("adds the artist to the title and keeps the description unchanged for title_and_description", () => {
    const base = mapLotToLotFields(testLot(), testSale(), 1, testAtgConfig);
    const fields = mapLotToLotFields(testLot(), testSale(), 1, {
      ...testAtgConfig,
      artistPlacement: "title_and_description",
    });

    expect(fields.Title).toBe("Jane Painter - Untitled (Blue)");
    expect(fields.LongDescription).toBe(base.LongDescription);
  });

  it("keeps the plain title when the lot has no artist, for title_and_description", () => {
    const fields = mapLotToLotFields(testLot({ artistName: null }), testSale(), 1, {
      ...testAtgConfig,
      artistPlacement: "title_and_description",
    });

    expect(fields.Title).toBe("Untitled (Blue)");
  });

  it("keeps the bid-locked hash the same whether the artist is only in the description or also in the title", () => {
    const inDescription = mapLotToLotFields(testLot(), testSale(), 1, testAtgConfig);
    const inBoth = mapLotToLotFields(testLot(), testSale(), 1, {
      ...testAtgConfig,
      artistPlacement: "title_and_description",
    });

    expect(inBoth.Title).not.toBe(inDescription.Title);
    expect(bidLockedFieldsHash(inBoth)).toBe(bidLockedFieldsHash(inDescription));
  });

  it("clips a long artist name and title to the title limit for title_and_description", () => {
    const fields = mapLotToLotFields(
      testLot({ artistName: "A".repeat(90), title: "Untitled (Blue)" }),
      testSale(),
      1,
      { ...testAtgConfig, artistPlacement: "title_and_description" },
    );

    expect(fields.Title).toHaveLength(100);
    expect(fields.Title.startsWith("A".repeat(90))).toBe(true);
    expect(fields.Title.endsWith("…")).toBe(true);
  });

  it.each(["title_prefix", "title_and_description"] as const)(
    "does not repeat the artist when the title already names them, for %s",
    (artistPlacement) => {
      const fields = mapLotToLotFields(
        testLot({ title: "Portrait by JANE PAINTER" }),
        testSale(),
        1,
        { ...testAtgConfig, artistPlacement },
      );

      expect(fields.Title).toBe("Portrait by JANE PAINTER");
    },
  );

  it("truncates LongDescription at 8000 chars", () => {
    const fields = mapLotToLotFields(
      testLot({ description: "y".repeat(9000) }),
      testSale(),
      1,
      testAtgConfig,
    );
    expect(fields.LongDescription).toHaveLength(8000);
  });

  it("refuses a lot whose premium differs from the sale, ignoring formatting", () => {
    expect(() =>
      mapLotToLotFields(testLot({ buyerPremiumRate: "0.2000" }), testSale(), 1, testAtgConfig),
    ).toThrow(/one buyer's premium per auction/);
    expect(() =>
      mapLotToLotFields(testLot({ buyerPremiumRate: "0.25" }), testSale(), 1, testAtgConfig),
    ).not.toThrow();
  });

  it("omits EndTimeUtc for live auctions", () => {
    const sale = testSale({ atgSettings: { auctionType: "Live", distribution: "private_test" } });
    expect(mapLotToLotFields(testLot(), sale, 1, testAtgConfig).EndTimeUtc).toBeUndefined();
  });

  it.each([
    [{ estimate: { low: "800", high: "1200", currency: "EUR" } }],
    [{ estimate: { low: "1200", high: "800", currency: "GBP" } }],
    [{ estimate: { low: "", high: "800", currency: "GBP" } }],
    [{}],
  ])("skips estimates that are foreign-currency, inverted or incomplete (%j)", (details) => {
    const fields = mapLotToLotFields(
      testLot({ marketingDetails: details }),
      testSale(),
      1,
      testAtgConfig,
    );
    expect(fields.LowEstimate).toBeUndefined();
    expect(fields.HighEstimate).toBeUndefined();
  });

  it("refuses lots without a lot number", () => {
    expect(() =>
      mapLotToLotFields(testLot({ lotNumber: null }), testSale(), 1, testAtgConfig),
    ).toThrow(AtgMappingError);
  });

  it("never sends Status: the request schemas have no such field", () => {
    expect(mapLotToLotFields(testLot(), testSale(), 1, testAtgConfig)).not.toHaveProperty("Status");
  });

  it("drops zero or empty prices", () => {
    const fields = mapLotToLotFields(
      testLot({ reservePrice: null, buyNowPrice: "0.00" }),
      testSale(),
      1,
      testAtgConfig,
    );
    expect(fields.Reserve).toBeUndefined();
    expect(fields.BuyItNowPrice).toBeUndefined();
  });
});

describe("lot images", () => {
  it("resolves storage keys against the media origin, keeps absolute URLs, and caps the count", () => {
    const urls = resolveLotImageUrls(
      testLot({
        images: ["lots/a b.jpg", "https://cdn.other/x.jpg", "/lots/c.jpg", "", "lots/d.jpg"],
      }),
      testAtgConfig,
    );
    expect(urls).toEqual([
      "https://media.example/lots/a%20b.jpg",
      "https://cdn.other/x.jpg",
      "https://media.example/lots/c.jpg",
    ]);
  });

  it("names images in GAP order", () => {
    expect([0, 1, 2].map(gapImageName)).toEqual(["1.jpg", "1-1.jpg", "1-2.jpg"]);
  });
});

describe("bidLockedFieldsHash", () => {
  const base = mapLotToLotFields(testLot(), testSale(), 1, testAtgConfig);

  it("ignores fields ATG still allows after bidding", () => {
    expect(bidLockedFieldsHash({ ...base, Title: "Renamed", SequenceNumber: 9 })).toBe(
      bidLockedFieldsHash(base),
    );
  });

  it.each([
    ["LongDescription", "changed"],
    ["Reserve", 900],
    ["LowEstimate", 700],
    ["HighEstimate", 1300],
    ["OpeningPrice", 400],
  ])("changes when %s changes", (key, value) => {
    expect(bidLockedFieldsHash({ ...base, [key]: value })).not.toBe(bidLockedFieldsHash(base));
  });
});

describe("payloadHash", () => {
  it("ignores key order and undefined values", () => {
    expect(payloadHash({ a: 1, b: [1, { c: 2, d: undefined }] })).toBe(
      payloadHash({ b: [1, { c: 2 }], a: 1 }),
    );
    expect(payloadHash({ a: 1 })).not.toBe(payloadHash({ a: 2 }));
  });
});
