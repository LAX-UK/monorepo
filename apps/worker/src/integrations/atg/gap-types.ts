/**
 * Subset of the GAP API (OpenAPI 2, `https://api.globalauctionplatform.com/swagger/docs/v1`)
 * used by the LAX integration. Field names match the wire format exactly.
 */

/** GAP also defines catalogue and tender types; ATG allows LAX only these two. */
export type GapAuctionTypeAndListing = "Live" | "Timed";

export type GapAuctionListing = {
  PlatformCode: string;
  AuctionTypeAndListing: GapAuctionTypeAndListing;
  /** Server-required in practice although optional in Swagger. */
  CategoryName: string;
  Private: boolean;
};

export type GapAuctionDate = {
  Starts: string;
  Ends: string;
};

/** Fields shared by `CreateAuctionRequest` and `UpdateAuctionRequest`. */
export type GapAuctionFields = {
  Title: string;
  ClientId?: string;
  AuctionListings: GapAuctionListing[];
  /** Windows timezone ID (e.g. `GMT Standard Time`), not IANA. */
  TimezoneId: string;
  Currency: string;
  CountryCode: string;
  IncrementSetId: string;
  /** Fee rates are percentages (25 = 25%); the VAT fields are multipliers (0.2 = 20% VAT). */
  BuyersPremium?: number;
  BuyersPremiumVatRate?: number;
  InternetSurchargeRate?: number;
  InternetSurchargeVatRate?: number;
  Address1?: string;
  Address2?: string;
  TownCity?: string;
  Postcode?: string;
  Country?: string;
  ImportantInformation?: string;
  Terms?: string;
  TimedStart?: string;
  TimedFirstLotEnds?: string;
  SaleDates?: GapAuctionDate[];
  ClientsAuctionId?: string;
};

export type GapCreateAuctionRequest = GapAuctionFields;
export type GapUpdateAuctionRequest = GapAuctionFields & { AuctionId: string };

/** Fields shared by `CreateLotRequest` and `UpdateLotRequest`. */
export type GapLotFields = {
  AuctionId: string;
  /** Max 20 chars, unique within the auction. */
  LotNumber: string;
  /** Max 100 chars. */
  Title: string;
  /** Max 8000 chars; server-required in practice. */
  LongDescription: string;
  CategoryName: string;
  Quantity: number;
  SequenceNumber?: number;
  LowEstimate?: number;
  HighEstimate?: number;
  Reserve?: number;
  OpeningPrice?: number;
  BuyItNowPrice?: number;
  EndTimeUtc?: string;
  /** The lot's copy of the auction's charges; percentage rates, VAT fields as multipliers (0.2). */
  BuyersPremiumVatRate?: number;
  InternetSurchargePercent?: number;
  InternetSurchargeVatRate?: number;
};

export type GapCreateLotRequest = GapLotFields;
export type GapUpdateLotRequest = GapLotFields & { LotId: string };

export type GapAddUrlImageToLotRequest = {
  LotId: string;
  /** `1` for the primary image, then `1-1`, `1-2`, … */
  ImageName: string;
  Url: string;
};

/** `GET /Lot/v2/GetLots/{auctionId}` item (fields LAX reads). */
export type GapLotResponse = {
  LotId?: string | null;
  LotNumber?: string | null;
  Status?: number | null;
  Sold?: boolean | null;
  HammerPrice?: number | null;
  CurrentMaxBid?: number | null;
  NumberOfBids?: number | null;
  WinningBidderId?: string | null;
  EndTimeUtc?: string | null;
};

/** `GET /Lot/GetSaleResults/{auctionId}` item (fields LAX reads). */
export type GapSaleResultResponse = {
  LotId?: string | null;
  LotNumber?: string | null;
  LotStatus?: string | null;
  NumberOfBids?: number | null;
  PaddleNumber?: string | null;
  HammerPrice?: number | null;
  TotalHammerPrice?: number | null;
  EndTimeUtc?: string | null;
};

/** `GET /Auction/GetAuctionById/{id}` and `GetAuctionsByClientId/{id}` item (fields LAX reads). */
export type GapAuctionResponse = {
  AuctionId?: string | null;
  ClientsAuctionId?: string | null;
  IsApproved?: boolean | null;
  IsPublished?: boolean | null;
  AuctionStatusCode?: number | null;
  /** Dates as the create request sends them; whether the response carries them is unconfirmed. */
  TimedStart?: string | null;
  TimedFirstLotEnds?: string | null;
  SaleDates?: GapAuctionDate[] | null;
  /** Percentage rates, VAT fields as multipliers: the same units the create request takes. */
  BuyersPremium?: number | null;
  BuyersPremiumVatRate?: number | null;
  InternetSurchargeRate?: number | null;
  InternetSurchargeVatRate?: number | null;
};

/** `GET /Clients/{clientId}` (fields LAX reads). */
export type GapClientResponse = {
  DefaultInternetSurchargeRate?: number | null;
  AltInternetSurchargeRate?: number | null;
};

/** `GET /Clients/GetIncrementDetails/{clientId}` item (fields LAX reads). */
export type GapIncrementDetailsResponse = {
  IncrementSetId?: string | null;
  IncrementSetName?: string | null;
};

/** `GET /Auction/GetSupportedCategories/{platformCode}` item. */
export type GapSupportedCategoryResponse = {
  CategoryName?: string | null;
};

/** ServiceStack error envelope returned by GAP on failures. */
export type GapErrorBody = {
  ResponseStatus?: { ErrorCode?: string; Message?: string } | null;
  Message?: string;
};
