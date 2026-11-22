import { ShopDomainError } from "./shop-domain-error.js";

/**
 * A run is the set of prints one artwork sells. Its kind, size and allocation are decided when it
 * is created; the facts staff confirm about it live in edition-facts.ts. Everything here is pure.
 */

export const SHOP_EDITION_COUNT = 24 as const;
export const BUYER_ENTITLEMENT_COUNT = 10 as const;
export const ARTIST_ALLOCATION_COUNT = 10 as const;
export const LAX_ALLOCATION_COUNT = 4 as const;

/** A custom limited run holds this many prints, at least and at most. */
export const CUSTOM_RUN_MIN_SIZE = 2 as const;
export const CUSTOM_RUN_MAX_SIZE = 500 as const;
/** The most prints one batch adds to an open run, whoever they go to. */
export const STOCK_BATCH_LIMIT = 500 as const;

export type EditionAllocationKind = "original_buyer_entitlement" | "artist" | "lax";

export type RunAllocation = { buyer: number; artist: number; lax: number };

export const PROOF_TYPES = ["ap", "pp", "hc"] as const;
export type ProofType = (typeof PROOF_TYPES)[number];

/** Proofs kept outside the edition, recorded on the main run. BAT is kept but not listed for sale. */
export type ProofsKept = { ap: number; pp: number; hc: number; bat: number };

/**
 * How an open run divides each batch of new stock: whole numbers for the buyer of the original
 * (the collector), the artist and LAX, read as a ratio (10 / 10 / 4 is "10 of every 24").
 */
export type OpenRatio = RunAllocation;

export type LaxStandardRun = { type: "lax_standard" };
export type CustomLimitedRun = {
  type: "custom_limited";
  size: number;
  allocation: RunAllocation;
  /** Whether the run is linked to an original on lax.art, which buyer prints depend on. */
  linkedToOriginal: boolean;
};
export type OpenRun = { type: "open"; ratio: OpenRatio };
export type ProofRun = {
  type: "proof";
  proofType: ProofType;
  size: number;
  /** Who owns the proofs: the artist by default for AP, LAX for PP. */
  owner: "artist" | "lax";
  mainRunId: string;
  /** How many proofs of this type the main run kept. The listing cannot exceed it. */
  proofsKeptOnMain: number;
};
export type MainRunSpec = LaxStandardRun | CustomLimitedRun | OpenRun;
/** Another main run of the same image with its own facts, linked to the first run. */
export type CompanionRun = { type: "companion"; mainRunId: string; run: MainRunSpec };

/**
 * One print of a numbered run or proof listing that differs from the rest and is sold on its own
 * (see print-exception.ts). The listing holds that one print; the run it came from is `mainRunId`.
 */
export type SetApartRun = { type: "set_apart"; mainRunId: string; owner: "artist" | "lax" };

export type EditionRunSpec = MainRunSpec | ProofRun | CompanionRun | SetApartRun;

export const LAX_STANDARD_RUN: LaxStandardRun = { type: "lax_standard" };

export const LAX_STANDARD_ALLOCATION: RunAllocation = {
  buyer: BUYER_ENTITLEMENT_COUNT,
  artist: ARTIST_ALLOCATION_COUNT,
  lax: LAX_ALLOCATION_COUNT,
};

export type PlannedEdition = {
  /** The number printed on the print; null for open-edition prints and proofs. */
  editionNumber: number | null;
  /** Identifies the print in its run and orders picking; equal to the number on numbered runs. */
  stockRef: number;
  /** Proof listings only. */
  proofNumber: number | null;
  allocation: EditionAllocationKind;
  /**
   * Open edition batches only: a LAX print made from the collector's part of a batch while the
   * original had not sold. It stays LAX's; the mark records why LAX holds it.
   */
  heldForBuyer?: boolean;
};

export type PrintIdentity = {
  editionNumber: number | null;
  proofNumber: number | null;
  stockRef: number;
};

function mainRunOf(spec: EditionRunSpec): MainRunSpec | null {
  if (spec.type === "proof" || spec.type === "set_apart") return null;
  return spec.type === "companion" ? spec.run : spec;
}

export function isOpenRun(spec: EditionRunSpec): boolean {
  return mainRunOf(spec)?.type === "open";
}

/** The number of prints in a limited run; null for an open run. Proofs are never part of it. */
export function runSize(spec: EditionRunSpec): number | null {
  if (spec.type === "proof") return spec.size;
  if (spec.type === "set_apart") return 1;
  const main = mainRunOf(spec);
  if (!main || main.type === "open") return null;
  return main.type === "lax_standard" ? SHOP_EDITION_COUNT : main.size;
}

/** Who holds the prints of a limited run; null for an open run. */
export function runAllocation(spec: EditionRunSpec): RunAllocation | null {
  if (spec.type === "proof") {
    return {
      buyer: 0,
      artist: spec.owner === "artist" ? spec.size : 0,
      lax: spec.owner === "lax" ? spec.size : 0,
    };
  }
  if (spec.type === "set_apart") {
    return {
      buyer: 0,
      artist: spec.owner === "artist" ? 1 : 0,
      lax: spec.owner === "lax" ? 1 : 0,
    };
  }
  const main = mainRunOf(spec);
  if (!main || main.type === "open") return null;
  return main.type === "lax_standard" ? LAX_STANDARD_ALLOCATION : main.allocation;
}

export function proofsKeptFor(kept: ProofsKept, type: ProofType): number {
  return kept[type];
}

function isWholeNumber(value: number): boolean {
  return Number.isInteger(value) && value >= 0;
}

/** Rules 1 to 5 and 9: whether the spec describes a run the shop can sell. */
export function assertValidRunSpec(spec: EditionRunSpec): void {
  if (spec.type === "lax_standard") return;
  if (spec.type === "set_apart") {
    if (spec.owner !== "artist" && spec.owner !== "lax") {
      throw new ShopDomainError("A print set apart belongs to the artist or to LAX");
    }
    return;
  }
  if (spec.type === "companion") {
    assertValidRunSpec(spec.run);
    return;
  }
  if (spec.type === "open") {
    assertValidOpenRatio(spec.ratio);
    return;
  }
  if (spec.type === "proof") {
    if (!Number.isInteger(spec.size) || spec.size < 1) {
      throw new ShopDomainError("List at least one proof");
    }
    if (spec.size > spec.proofsKeptOnMain) {
      throw new ShopDomainError(
        `The main run kept ${spec.proofsKeptOnMain} of these proofs, so ${spec.size} cannot be listed`,
      );
    }
    return;
  }
  assertValidCustomRun(spec);
}

function assertValidCustomRun(spec: CustomLimitedRun): void {
  const { size, allocation } = spec;
  if (!Number.isInteger(size) || size < CUSTOM_RUN_MIN_SIZE || size > CUSTOM_RUN_MAX_SIZE) {
    throw new ShopDomainError(
      `The size must be between ${CUSTOM_RUN_MIN_SIZE} and ${CUSTOM_RUN_MAX_SIZE}`,
    );
  }
  if (![allocation.buyer, allocation.artist, allocation.lax].every(isWholeNumber)) {
    throw new ShopDomainError("Allocation counts must be whole numbers, 0 or more");
  }
  const allocated = allocation.buyer + allocation.artist + allocation.lax;
  if (allocated < size) {
    throw new ShopDomainError(`Allocate every print: ${size - allocated} are not allocated`);
  }
  if (allocated > size) {
    throw new ShopDomainError(`Too many prints are allocated: ${allocated - size} over the size`);
  }
  if (allocation.buyer > 0 && !spec.linkedToOriginal) {
    throw new ShopDomainError(
      "Buyer prints need an original on lax.art. Link the original or set buyers to 0",
    );
  }
  if (allocation.artist + allocation.lax < 1) {
    throw new ShopDomainError("At least one print must belong to the artist or LAX");
  }
}

/** The ratio an open run starts with: the LAX standard 10 / 10 / 4. */
export const DEFAULT_OPEN_RATIO: OpenRatio = LAX_STANDARD_ALLOCATION;

/** Whole numbers, 0 or more, with at least one print in total. */
export function assertValidOpenRatio(ratio: OpenRatio): void {
  if (![ratio.buyer, ratio.artist, ratio.lax].every(isWholeNumber)) {
    throw new ShopDomainError("The ratio must be whole numbers, 0 or more");
  }
  if (ratio.buyer + ratio.artist + ratio.lax < 1) {
    throw new ShopDomainError("The ratio needs at least 1 print in total");
  }
}

/**
 * The ratio equal to a split stored before open editions had a collector share: the artist's
 * percent, none for the collector, the rest for LAX. 50 % reads as 0 / 50 / 50.
 */
export function openRatioFromArtistPct(artistPct: number): OpenRatio {
  return { buyer: 0, artist: artistPct, lax: 100 - artistPct };
}

/**
 * The artist's percent an open run's ratio gives, with the collector's part folded into LAX's
 * (10 / 10 / 4 gives 42). The release before the ratio reads an open run by this percent only, so
 * it is still written next to the ratio (on the artwork row and in order snapshots), and the 0409
 * rollback computes the same value.
 */
export function artistPctFromOpenRatio(ratio: OpenRatio): number {
  return Math.round((100 * ratio.artist) / (ratio.buyer + ratio.artist + ratio.lax));
}

/** An open run as stored in JSON: its ratio, plus the percent split older readers need. */
export type StoredOpenRun = OpenRun & { defaultSplit: { artistPct: number; laxPct: number } };

/**
 * A run spec as stored in JSON (order snapshots): an open run, also inside a companion, carries
 * `defaultSplit` next to its ratio, so the release before the ratio can still read it. Readers of
 * this release prefer the ratio (`upgradeStoredRunSpec`).
 */
export function toStoredRunSpec(spec: EditionRunSpec): EditionRunSpec {
  const stored = (run: OpenRun): StoredOpenRun => {
    const artistPct = artistPctFromOpenRatio(run.ratio);
    return { ...run, defaultSplit: { artistPct, laxPct: 100 - artistPct } };
  };
  if (spec.type === "open") return stored(spec);
  if (spec.type === "companion" && spec.run.type === "open") {
    return { ...spec, run: stored(spec.run) };
  }
  return spec;
}

/**
 * Reads a run spec stored as JSON. One stored before open runs carried a ratio (`defaultSplit`, in
 * percent) is read as the same run with its equal ratio; one that has both keeps its ratio and
 * drops the percent. Any other spec is returned as it is.
 */
export function upgradeStoredRunSpec(spec: EditionRunSpec): EditionRunSpec {
  const legacy = (run: unknown): OpenRun | null => {
    const value = run as {
      type?: unknown;
      ratio?: OpenRatio;
      defaultSplit?: { artistPct?: unknown };
    };
    if (value.type !== "open") return null;
    if (value.ratio !== undefined) {
      return "defaultSplit" in value ? { type: "open", ratio: value.ratio } : null;
    }
    const pct = value.defaultSplit?.artistPct;
    return typeof pct === "number" ? { type: "open", ratio: openRatioFromArtistPct(pct) } : null;
  };
  if (spec.type === "companion") {
    const run = legacy(spec.run);
    return run ? { ...spec, run } : spec;
  }
  return legacy(spec) ?? spec;
}

/** The order rounding favours on a tie: the collector, then the artist, then LAX. */
const RATIO_TIE_ORDER = ["buyer", "artist", "lax"] as const;

/**
 * Divides a batch of `quantity` prints by an open run's ratio. Each owner gets the whole part of
 * their share; the prints left over go one each to the largest remainders, ties going collector,
 * then artist, then LAX. The parts always add up to `quantity`. With no collector share this gives
 * exactly what the old percent split gave (a half print went to the artist).
 */
export function divideOpenBatch(quantity: number, ratio: OpenRatio): RunAllocation {
  assertValidOpenRatio(ratio);
  if (!isWholeNumber(quantity)) {
    throw new ShopDomainError("A batch is a whole number of prints, 0 or more");
  }
  const total = ratio.buyer + ratio.artist + ratio.lax;
  const parts = { buyer: 0, artist: 0, lax: 0 };
  const remainders = { buyer: 0, artist: 0, lax: 0 };
  for (const key of RATIO_TIE_ORDER) {
    const scaled = quantity * ratio[key];
    parts[key] = Math.floor(scaled / total);
    remainders[key] = scaled % total;
  }
  let left = quantity - parts.buyer - parts.artist - parts.lax;
  // Stable sort: equal remainders keep the tie order.
  const byRemainder = [...RATIO_TIE_ORDER].sort((a, b) => remainders[b] - remainders[a]);
  for (const key of byRemainder) {
    if (left === 0) break;
    parts[key] += 1;
    left -= 1;
  }
  return parts;
}

/** Who a batch's prints go to once the collector is known, or not yet. */
export type OpenBatchCounts = {
  /** Prints owned by the buyer of the original. */
  buyer: number;
  artist: number;
  /** Every print LAX owns, including those held for the collector. */
  lax: number;
  /** Of LAX's prints, those made from the collector's part while the original had not sold. */
  heldForBuyer: number;
};

/**
 * Rule for open runs: the collector's part of a batch goes to the collector once the original has
 * sold; until then LAX holds it, marked as held for the collector. Earlier batches never move.
 */
export function allocateOpenBatch(
  parts: RunAllocation,
  collector: { known: boolean },
): OpenBatchCounts {
  if (![parts.buyer, parts.artist, parts.lax].every(isWholeNumber)) {
    throw new ShopDomainError("Add whole numbers of prints for each owner");
  }
  return collector.known
    ? { buyer: parts.buyer, artist: parts.artist, lax: parts.lax, heldForBuyer: 0 }
    : { buyer: 0, artist: parts.artist, lax: parts.lax + parts.buyer, heldForBuyer: parts.buyer };
}

/**
 * The split staff start from when they pick a custom run: the standard 10 / 10 / 4 scaled to the
 * size and rounded, with the remainder going to LAX.
 */
export function defaultCustomAllocation(size: number): RunAllocation {
  const share = Math.round((size * BUYER_ENTITLEMENT_COUNT) / SHOP_EDITION_COUNT);
  const buyer = Math.min(share, size);
  const artist = Math.min(share, size - buyer);
  return { buyer, artist, lax: size - buyer - artist };
}

export type AllocationRange = { allocation: EditionAllocationKind; from: number; to: number };

/** How numbers fall across owners: buyers first, then the artist, then LAX. Empty groups are left out. */
export function allocationNumbering(allocation: RunAllocation): AllocationRange[] {
  const groups: Array<[EditionAllocationKind, number]> = [
    ["original_buyer_entitlement", allocation.buyer],
    ["artist", allocation.artist],
    ["lax", allocation.lax],
  ];
  const ranges: AllocationRange[] = [];
  let next = 1;
  for (const [kind, count] of groups) {
    if (count > 0) ranges.push({ allocation: kind, from: next, to: next + count - 1 });
    next += count;
  }
  return ranges;
}

function planNumbered(allocation: RunAllocation): PlannedEdition[] {
  const plan: PlannedEdition[] = [];
  for (const range of allocationNumbering(allocation)) {
    for (let number = range.from; number <= range.to; number++) {
      plan.push({
        editionNumber: number,
        stockRef: number,
        proofNumber: null,
        allocation: range.allocation,
      });
    }
  }
  return plan;
}

/**
 * The prints a run starts with. Limited runs are numbered 1 to size: buyers first, then the
 * artist, then LAX. A proof listing is numbered 1 to size as proofs. An open run starts with no
 * prints; stock is added in batches (see planOpenEditionBatch).
 */
export function planEditionRun(spec: EditionRunSpec): PlannedEdition[] {
  assertValidRunSpec(spec);
  if (spec.type === "set_apart") {
    throw new ShopDomainError("A print set apart is moved from its run, not planned");
  }
  if (spec.type === "proof") {
    return Array.from({ length: spec.size }, (_, index) => ({
      editionNumber: null,
      stockRef: index + 1,
      proofNumber: index + 1,
      allocation: spec.owner,
    }));
  }
  const allocation = runAllocation(spec);
  return allocation ? planNumbered(allocation) : [];
}

/**
 * The prints one batch adds to an open run: unnumbered, in stock order from `firstStockRef`. The
 * collector's part comes first (their own prints, or LAX's held for them), then the artist's,
 * then the rest of LAX's, as on a limited run.
 */
export function planOpenEditionBatch(input: {
  firstStockRef: number;
  buyerCount?: number;
  artistCount: number;
  laxCount: number;
  heldForBuyerCount?: number;
}): PlannedEdition[] {
  const { firstStockRef, artistCount, laxCount } = input;
  const buyerCount = input.buyerCount ?? 0;
  const heldCount = input.heldForBuyerCount ?? 0;
  if (!Number.isInteger(firstStockRef) || firstStockRef < 1) {
    throw new ShopDomainError("The first stock reference must be 1 or more");
  }
  const counts = [buyerCount, artistCount, laxCount, heldCount];
  if (!counts.every(isWholeNumber) || buyerCount + artistCount + laxCount < 1) {
    throw new ShopDomainError("Add at least one print, with whole numbers for each owner");
  }
  if (heldCount > laxCount) {
    throw new ShopDomainError("Prints held for the collector are LAX's, so LAX must hold them");
  }
  if (buyerCount > 0 && heldCount > 0) {
    throw new ShopDomainError("A batch gives the collector their prints or holds them, not both");
  }
  const owners: Array<Pick<PlannedEdition, "allocation" | "heldForBuyer">> = [
    ...Array.from({ length: buyerCount }, () => ({
      allocation: "original_buyer_entitlement" as const,
    })),
    ...Array.from({ length: heldCount }, () => ({
      allocation: "lax" as const,
      heldForBuyer: true,
    })),
    ...Array.from({ length: artistCount }, () => ({ allocation: "artist" as const })),
    ...Array.from({ length: laxCount - heldCount }, () => ({ allocation: "lax" as const })),
  ];
  return owners.map((owner, index) => ({
    editionNumber: null,
    stockRef: firstStockRef + index,
    proofNumber: null,
    ...owner,
  }));
}

function emptyCounts(): Record<EditionAllocationKind, number> {
  return { original_buyer_entitlement: 0, artist: 0, lax: 0 };
}

/**
 * Checks a plan against the run it was made for. Without a spec the plan must be the LAX
 * standard run, or empty (an artwork with no prints).
 */
export function assertValidEditionPlan(plan: PlannedEdition[], spec?: EditionRunSpec): void {
  if (!spec && plan.length === 0) return;
  const run = spec ?? LAX_STANDARD_RUN;
  assertValidRunSpec(run);
  if (run.type === "open") {
    if (plan.length > 0) throw new ShopDomainError("An open edition starts with no prints");
    return;
  }
  const size = runSize(run) ?? 0;
  if (plan.length !== size) {
    throw new ShopDomainError(`Expected ${size} editions, got ${plan.length}`);
  }
  assertPlanNumbering(plan, run, size);
  const expected = runAllocation(run) ?? { buyer: 0, artist: 0, lax: 0 };
  const counts = emptyCounts();
  for (const row of plan) counts[row.allocation] += 1;
  if (counts.original_buyer_entitlement !== expected.buyer) {
    throw new ShopDomainError("Invalid buyer entitlement allocation count");
  }
  if (counts.artist !== expected.artist) {
    throw new ShopDomainError("Invalid artist allocation count");
  }
  if (counts.lax !== expected.lax) {
    throw new ShopDomainError("Invalid LAX allocation count");
  }
}

function assertPlanNumbering(plan: PlannedEdition[], run: EditionRunSpec, size: number): void {
  const isProof = run.type === "proof";
  const printed = plan.map((row) => (isProof ? row.proofNumber : row.editionNumber));
  const unused = plan.map((row) => (isProof ? row.editionNumber : row.proofNumber));
  if (unused.some((value) => value !== null)) {
    throw new ShopDomainError(
      isProof
        ? "Proofs carry a proof number, not an edition number"
        : "Only proofs carry a proof number",
    );
  }
  const sorted = [...printed].sort((a, b) => (a ?? 0) - (b ?? 0));
  if (sorted.some((value, index) => value !== index + 1)) {
    throw new ShopDomainError(`Edition numbers must be exactly 1–${size}`);
  }
  if (plan.some((row) => row.stockRef !== (isProof ? row.proofNumber : row.editionNumber))) {
    throw new ShopDomainError("Stock references must match the print numbers");
  }
}

const PROOF_LABELS: Record<ProofType, string> = { ap: "AP", pp: "PP", hc: "HC" };

export function proofLabel(type: ProofType): string {
  return PROOF_LABELS[type];
}

/** The label on the print and its stock label: "7/24", "AP 2/3" or "OE-0021". Never stored. */
export function printLabel(print: PrintIdentity, run: EditionRunSpec): string {
  if (run.type === "proof") {
    return `${proofLabel(run.proofType)} ${print.proofNumber ?? print.stockRef}/${run.size}`;
  }
  const size = runSize(run);
  if (size === null) return `OE-${String(print.stockRef).padStart(4, "0")}`;
  return `${print.editionNumber ?? print.stockRef}/${size}`;
}

/** Rule 10: a proof or companion links to a main run by the same artist and of the same image. */
export function assertLinkableToMainRun(
  listing: { artistId: string; imageKey: string | null },
  main: {
    role: "main" | "proof" | "companion" | "set_apart";
    artistId: string;
    imageKey: string | null;
  },
): void {
  if (main.role === "proof" || main.role === "set_apart") {
    throw new ShopDomainError("A listing cannot be linked to a proof or to a print set apart");
  }
  if (main.artistId !== listing.artistId) {
    throw new ShopDomainError("A linked listing must be by the same artist as its main run");
  }
  if (main.imageKey === null || main.imageKey !== listing.imageKey) {
    throw new ShopDomainError("A linked listing must be of the same image as its main run");
  }
}

export type RunUsage = {
  /** Prints offered for sale, or already sold, in this run. */
  printsAuthorised: number;
  paidOrders: number;
};

export type RunLocks = { sizeAndAllocationLocked: boolean; factsLocked: boolean };

/** Rule 13: size and allocation lock when the first print is authorised; facts at the first paid order. */
export function runLocks(usage: RunUsage): RunLocks {
  return {
    sizeAndAllocationLocked: usage.printsAuthorised > 0 || usage.paidOrders > 0,
    factsLocked: usage.paidOrders > 0,
  };
}

export function assertRunSizeEditable(usage: RunUsage): void {
  if (runLocks(usage).sizeAndAllocationLocked) {
    throw new ShopDomainError("Prints have been offered for sale, so the run is fixed");
  }
}

export function assertFactsEditable(usage: RunUsage): void {
  if (runLocks(usage).factsLocked) {
    throw new ShopDomainError("Sold prints were described this way, so the facts are fixed");
  }
}

/** Rule 14: an owner may put on sale at most the prints they hold in the run. */
export function saleAuthorityCap(ownedCount: number): number {
  return Math.max(0, ownedCount);
}

export function assertAuthorityWithinOwnership(requested: number, ownedCount: number): void {
  if (!isWholeNumber(requested) || requested > saleAuthorityCap(ownedCount)) {
    throw new ShopDomainError(`You can offer at most ${saleAuthorityCap(ownedCount)} prints`);
  }
}
