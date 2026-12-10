import type { LotCardLineModel } from "@/lib/lot-card/lot-card-line";
import type { ResultsRowVM } from "@/lib/marketing/results-page.vm";
import type { DepartmentDisplayStyle, HomeSectionId, HomeSellingSource } from "@auction/domain";
import type { LotStatus } from "@auction/types";

export type HomeLink = { href: string; label: string };

/** One work on a home card: what the shared work card prints, as plain data. */
export type HomeLotCard = {
  id: string;
  href: string;
  title: string;
  artistName: string | null;
  imageUrl: string | null;
  /** How the lot's department shows its picture on a card. */
  displayStyle: DepartmentDisplayStyle;
  /** Whether a person can still follow the lot: it is live or coming up, not sold or ended. */
  watchable: boolean;
  /** The lot's state, for the card's button and its quick look. */
  status: LotStatus;
  /** Set while the lot sells on ATG: it is bid on there, so the card offers no button. */
  atgSaleState?: "live" | "ended";
  /** An ended lot's result as its payload gives it: true sold, false passed; absent if unknown. */
  hasWinner?: boolean;
  /** An ended lot whose result is still open: no result to show yet. */
  resultPending?: true;
  /** The zone of the lot's sale, which its times are quoted in; absent when not known. */
  timeZone?: string;
  /** Set when the lot's sale is in-room only: it takes no web bid, so the card offers none. */
  inRoomOnly?: true;
  /** What a room sale's card prints in place of a clock; set together with `inRoomOnly`. */
  inRoomLine?: string;
  /** The lot's sale, named under the card when lots from several sales share a section. */
  saleTitle?: string;
  /** "Lot 4": the card's "Lot N" line, which carries the save heart. */
  lotLabel: string;
  /** "Estimate £4,000 – £6,000"; null when staff set none. */
  estimate: string | null;
  /** The price and clock the card prints: the same line as every other lot card. */
  line: LotCardLineModel;
};

/** The lots section drawn from several sales; its link to more is optional. */
export type HomeLotPool = Omit<HomeLotRail, "seeAll"> & { seeAll?: HomeLink };

export type HomeLotRail = {
  heading: string;
  subtitle: string;
  seeAll: HomeLink;
  lots: HomeLotCard[];
};

/** A sale's staff-chosen cover as a card shows it: the file and the point that stays in frame. */
export type HomeCardImage = {
  src: string;
  alt: string;
  focal: { x: number; y: number };
  /** Width over height of the file, so a card can size what it asks the server for. */
  aspect: number;
};

/** What the date block does not say: how long to go; counts every second in the final hour. */
export type HomeComingUpTime = { text: string; tick?: { endsAt: string; template: string } };

/** One lot picture in a card's preview strip. */
export type HomeStripLot = {
  id: string;
  src: string;
  /** The lot's page and name, when the tile is its own link (a live sale's strip). */
  href?: string;
  label?: string;
};

/** A sale card's lot preview strip (spec H6): the pictures, and how many more lots there are. */
export type HomeLotStrip = { lots: HomeStripLot[]; moreCount: number };

/** One sale in the Coming up calendar. */
export type HomeComingUpRow = {
  id: string;
  href: string;
  /** "24 Dec": the day and month, always. */
  dateMain: string;
  /** "Thu · 10:00 GMT", with the year after it ("Mon · 10:00 GMT · 2027") when it is not this year. */
  dateSub: string;
  /** The start as an ISO instant, for the date's `<time>`. */
  startsAt: string;
  title: string;
  /** "In the room, London · 6 lots". */
  meta: string;
  /** How long to go: nothing beyond a week; days and hours within it; seconds in the final hour. */
  time: HomeComingUpTime | null;
  /** Where "Consign a work" leads, for a sale with no lots yet and a consignment deadline ahead. */
  consign: HomeLink | null;
  /** A few of the sale's lots; null unless the catalogue is out and enough lots have a photo. */
  strip?: HomeLotStrip | null;
};

export type HomeComingUp = {
  rows: HomeComingUpRow[];
  seeAll: HomeLink;
};

export type HomeResultsBand = {
  subtitle: string;
  seeAll: HomeLink;
  /** The latest sale only (see HOME_RESULTS_ROWS_MAX); it carries its price strip. */
  rows: ResultsRowVM[];
};

export type HomeDepartment = {
  id: string;
  name: string;
  href: string;
  imageUrl: string;
  /**
   * `staff` is the picture staff chose for the department, which fills the tile. `lot` is a work's
   * photograph, shown whole on the mat so a consigned work is never cropped.
   */
  imageSource: "staff" | "lot";
};

export type HomeArtistCard = {
  id: string;
  name: string;
  href: string;
  facts: string | null;
  caption: string | null;
  portraitUrl: string | null;
  workImageUrl: string | null;
};

export type HomeSelling = {
  /** "Consignments for Spring Modern British close Fri 15 Jan"; null when no deadline is set. */
  deadlineNote: string | null;
  /** Up to two pictures shown beside the copy; empty shows the placeholder. */
  imageUrls: string[];
  /** Where the pictures come from: sold works, the sale coming up, staff's still, or none. */
  source: HomeSellingSource;
  /** A line under the pictures naming where they come from; null when none is needed. */
  caption: string | null;
};

export type HomePressItem = {
  id: string;
  href: string;
  label: string;
  headline: string;
};

/** Every home section below the hero that has something to show; a missing key is hidden. */
/** The alerts panel: a few works from recent sales shown beside the sign-up. */
export type HomeAlertThumbnail = { src: string };
export type HomeAlerts = { thumbnails: HomeAlertThumbnail[] };

export type HomeSections = {
  bidNow?: HomeLotPool;
  highlights?: HomeLotPool;
  /** Where the "For you" row sits: it draws itself, so there is nothing to carry. */
  forYou?: true;
  topLotsOfSale?: HomeLotRail;
  comingUp?: HomeComingUp;
  notableResults?: HomeLotRail;
  recentResults?: HomeResultsBand;
  departments?: HomeDepartment[];
  artists?: HomeArtistCard[];
  selling?: HomeSelling;
  alerts?: HomeAlerts;
  fromLaxAndPress?: HomePressItem[];
};

export type HomeSectionKey = keyof HomeSections & HomeSectionId;
