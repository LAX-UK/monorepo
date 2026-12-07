import { createHash } from "node:crypto";
import type { AtgLotSnapshot, AtgSaleSnapshot, AtgSyncConfig, AtgVenue } from "./atg-types.js";
import { toGapDate } from "./gap-date.js";
import type { GapAuctionFields, GapAuctionTypeAndListing, GapLotFields } from "./gap-types.js";
import { toWindowsTimezoneId } from "./windows-timezone.js";

const TITLE_MAX = 100;
const AUCTION_TITLE_MAX = 250;
const LONG_DESCRIPTION_MAX = 8000;
const LOT_NUMBER_MAX = 20;
const ADDRESS_MAX = 50;
const POSTCODE_MAX = 20;
const COUNTRY_MAX = 30;

/** A lot that cannot be represented on ATG until it is fixed in LAX. */
export class AtgMappingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AtgMappingError";
  }
}

function clip(value: string, max: number): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function optionalClip(value: string | null, max: number): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function money(value: string | null | undefined): number | undefined {
  if (value == null || value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** LAX stores premium as a fraction (`0.2500`); GAP expects a percentage (`25`). */
function percent(rate: string): number | undefined {
  const n = Number(rate);
  return Number.isFinite(n) ? Math.round(n * 10_000) / 100 : undefined;
}

function isTimed(sale: Pick<AtgSaleSnapshot, "atgSettings">): boolean {
  return sale.atgSettings.auctionType === "Timed";
}

/** ATG takes one flat buyer's premium per auction. */
export function assertSaleMappableForAtg(sale: AtgSaleSnapshot): void {
  if (sale.buyerPremiumTiers && sale.buyerPremiumTiers.length > 0) {
    throw new AtgMappingError("ATG needs a single flat buyer's premium; remove the bands.");
  }
}

/**
 * The address ATG shows bidders. Updates replace the whole auction, so one is always sent: the
 * sale's venue, or LAX's own address for a sale without one (online sales have no venue).
 */
function venueFor(sale: AtgSaleSnapshot, config: Pick<AtgSyncConfig, "houseVenue">): AtgVenue {
  if (!sale.locationAddressLine1?.trim()) return config.houseVenue;
  const venue: AtgVenue = {
    addressLine1: sale.locationAddressLine1,
    addressLine2: sale.locationAddressLine2,
    city: sale.locationCity ?? "",
    postcode: sale.locationPostcode ?? "",
    country: sale.locationCountry ?? "",
  };
  if ([venue.city, venue.postcode, venue.country].some((part) => !part.trim())) {
    throw new AtgMappingError(
      "The sale's venue is incomplete. Add its town, postcode and country in the sale's schedule before sending it to ATG.",
    );
  }
  return venue;
}

/** The sale's own zone as a Windows ID, or a mapping error the sale can be fixed from. */
function windowsZoneFor(sale: Pick<AtgSaleSnapshot, "timeZone">): string {
  try {
    return toWindowsTimezoneId(sale.timeZone);
  } catch {
    throw new AtgMappingError(`ATG has no matching time zone for "${sale.timeZone}".`);
  }
}

/**
 * GAP multiplies a fee by its VAT field, so VAT goes as a multiplier (20% → 0.2), while the fee
 * rates themselves go as percentages (25 → 25%). Sending 20 made ATG show 588% in fees.
 */
function gapVatMultiplier(vatPercent: number): number {
  return Math.round(vatPercent * 100) / 10_000;
}

/** ATG's own charges on top of the hammer: VAT on the premium, and the internet surcharge plus its VAT. */
function atgFeeFields(
  auctionType: GapAuctionTypeAndListing,
  config: Pick<AtgSyncConfig, "fees">,
): Required<
  Pick<
    GapAuctionFields,
    "BuyersPremiumVatRate" | "InternetSurchargeRate" | "InternetSurchargeVatRate"
  >
> {
  const surcharge = config.fees.internetSurchargeRate[auctionType];
  if (surcharge == null) {
    throw new AtgMappingError(
      `ATG has not confirmed its internet surcharge for ${auctionType.toLowerCase()} auctions. Ask ATG Seller Support before sending this sale.`,
    );
  }
  return {
    BuyersPremiumVatRate: gapVatMultiplier(config.fees.buyersPremiumVatRate),
    InternetSurchargeRate: surcharge,
    InternetSurchargeVatRate: gapVatMultiplier(config.fees.internetSurchargeVatRate),
  };
}

export function mapSaleToAuctionFields(
  sale: AtgSaleSnapshot,
  config: AtgSyncConfig,
): GapAuctionFields {
  assertSaleMappableForAtg(sale);
  const fields: GapAuctionFields = {
    Title: clip(sale.title.trim(), AUCTION_TITLE_MAX),
    AuctionListings: [
      {
        PlatformCode: config.platformCode,
        AuctionTypeAndListing: sale.atgSettings.auctionType,
        CategoryName: config.defaultCategory,
        Private: sale.atgSettings.distribution !== "public_marketplace",
      },
    ],
    TimezoneId: windowsZoneFor(sale),
    Currency: config.currency,
    CountryCode: config.countryCode,
    IncrementSetId: config.incrementSetId,
    ClientsAuctionId: sale.id,
  };
  if (config.clientId) fields.ClientId = config.clientId;
  const premium = percent(sale.buyerPremiumRate);
  if (premium !== undefined) fields.BuyersPremium = premium;
  Object.assign(fields, atgFeeFields(sale.atgSettings.auctionType, config));
  // ATG rejects SaleDates on a timed auction ("use TimedStart"), so each type sends only its own dates.
  if (isTimed(sale)) {
    fields.TimedStart = toGapDate(sale.startTime);
    fields.TimedFirstLotEnds = toGapDate(sale.endTime);
  } else {
    fields.SaleDates = [{ Starts: toGapDate(sale.startTime), Ends: toGapDate(sale.endTime) }];
  }
  const venue = venueFor(sale, config);
  const address1 = optionalClip(venue.addressLine1, ADDRESS_MAX);
  if (address1) fields.Address1 = address1;
  const address2 = optionalClip(venue.addressLine2, ADDRESS_MAX);
  if (address2) fields.Address2 = address2;
  const town = optionalClip(venue.city, ADDRESS_MAX);
  if (town) fields.TownCity = town;
  const postcode = optionalClip(venue.postcode, POSTCODE_MAX);
  if (postcode) fields.Postcode = postcode;
  const country = optionalClip(venue.country, COUNTRY_MAX);
  if (country) fields.Country = country;
  const info = sale.description?.trim();
  if (info) fields.ImportantInformation = info;
  const terms = sale.terms?.trim();
  if (terms) fields.Terms = terms;
  return fields;
}

function lotEstimate(
  lot: AtgLotSnapshot,
  currency: string,
): { low: number; high: number } | undefined {
  const raw = lot.marketingDetails.estimate;
  if (!raw || typeof raw !== "object") return undefined;
  const { low, high, currency: estimateCurrency } = raw as Record<string, unknown>;
  if (typeof estimateCurrency === "string" && estimateCurrency && estimateCurrency !== currency) {
    return undefined;
  }
  const lowN = money(typeof low === "string" ? low : undefined);
  const highN = money(typeof high === "string" ? high : undefined);
  return lowN !== undefined && highN !== undefined && highN >= lowN
    ? { low: lowN, high: highN }
    : undefined;
}

type ArtistPlacement = AtgSyncConfig["artistPlacement"];

function artistInTitle(placement: ArtistPlacement): boolean {
  return placement === "title_prefix" || placement === "title_and_description";
}

function artistInDescription(placement: ArtistPlacement): boolean {
  return placement === "description" || placement === "title_and_description";
}

function lotTitle(lot: AtgLotSnapshot, config: AtgSyncConfig): string {
  const title = lot.title.trim();
  const artist = lot.artistName?.trim();
  const alreadyNamed = artist ? title.toLowerCase().includes(artist.toLowerCase()) : false;
  const full =
    artistInTitle(config.artistPlacement) && artist && !alreadyNamed
      ? `${artist} - ${title}`
      : title;
  return clip(full, TITLE_MAX);
}

function lotLongDescription(lot: AtgLotSnapshot, config: AtgSyncConfig): string {
  const artist = lot.artistName?.trim();
  const lines = [
    artistInDescription(config.artistPlacement) && artist ? artist : null,
    lot.title.trim(),
    lot.medium?.trim() || null,
    lot.dimensions?.trim() || null,
  ].filter((line): line is string => Boolean(line));
  const body = lot.description?.trim();
  const text = body ? `${lines.join("\n")}\n\n${body}` : lines.join("\n");
  return clip(text, LONG_DESCRIPTION_MAX);
}

/** `AuctionId` is filled in by the sync service once the auction exists. */
export function mapLotToLotFields(
  lot: AtgLotSnapshot,
  sale: Pick<AtgSaleSnapshot, "buyerPremiumRate" | "atgSettings">,
  sequence: number,
  config: AtgSyncConfig,
): Omit<GapLotFields, "AuctionId"> {
  if (percent(lot.buyerPremiumRate) !== percent(sale.buyerPremiumRate)) {
    throw new AtgMappingError(
      "ATG takes one buyer's premium per auction; set this lot's rate to the sale's rate",
    );
  }
  if (lot.lotNumber == null) {
    throw new AtgMappingError("Lot number is required before the lot can be sent to ATG");
  }
  const lotNumber = String(lot.lotNumber);
  if (lotNumber.length > LOT_NUMBER_MAX) {
    throw new AtgMappingError(`Lot number exceeds ${LOT_NUMBER_MAX} characters`);
  }
  const fields: Omit<GapLotFields, "AuctionId"> = {
    LotNumber: lotNumber,
    Title: lotTitle(lot, config),
    LongDescription: lotLongDescription(lot, config),
    CategoryName: config.defaultCategory,
    Quantity: 1,
    SequenceNumber: sequence,
  };
  const estimate = lotEstimate(lot, config.currency);
  if (estimate) {
    fields.LowEstimate = estimate.low;
    fields.HighEstimate = estimate.high;
  }
  const opening = money(lot.startingPrice);
  if (opening !== undefined) fields.OpeningPrice = opening;
  const reserve = money(lot.reservePrice);
  if (reserve !== undefined) fields.Reserve = reserve;
  const buyNow = money(lot.buyNowPrice);
  if (buyNow !== undefined) fields.BuyItNowPrice = buyNow;
  if (isTimed(sale)) fields.EndTimeUtc = toGapDate(lot.endTime);
  // ATG keeps the charges on each lot too, so a lot never shows bidders different charges from its auction.
  const fees = atgFeeFields(sale.atgSettings.auctionType, config);
  fields.BuyersPremiumVatRate = fees.BuyersPremiumVatRate;
  fields.InternetSurchargePercent = fees.InternetSurchargeRate;
  fields.InternetSurchargeVatRate = fees.InternetSurchargeVatRate;
  return fields;
}

/** Lot fields ATG refuses to change once the lot has a bid. */
const BID_LOCKED_LOT_FIELDS = [
  "LongDescription",
  "Reserve",
  "LowEstimate",
  "HighEstimate",
  "OpeningPrice",
] as const satisfies readonly (keyof GapLotFields)[];

/** Hash of the bid-locked fields only, to tell locked edits from safe ones after bidding. */
export function bidLockedFieldsHash(fields: Partial<GapLotFields>): string {
  return payloadHash(Object.fromEntries(BID_LOCKED_LOT_FIELDS.map((key) => [key, fields[key]])));
}

/** Stored values are either absolute URLs or storage keys under the public media origin. */
export function resolveLotImageUrls(lot: AtgLotSnapshot, config: AtgSyncConfig): string[] {
  const base = config.mediaBaseUrl.replace(/\/+$/, "");
  return lot.images
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, config.maxImagesPerLot)
    .map((value) =>
      /^https?:\/\//i.test(value)
        ? value
        : `${base}/${value.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/")}`,
    );
}

/**
 * GAP orders images by name: `1.jpg` is primary, then `1-1.jpg`, `1-2.jpg`, … ATG rejects a name
 * without an image extension ("Invalid image extension").
 */
export function gapImageName(index: number): string {
  return index === 0 ? "1.jpg" : `1-${index}.jpg`;
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Order-independent hash of a mapped payload, used to skip unchanged updates. */
export function payloadHash(payload: unknown): string {
  return createHash("sha256").update(stableStringify(payload)).digest("hex");
}
