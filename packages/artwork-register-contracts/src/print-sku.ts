/**
 * The print SKU: `{print group code}-{SIZE}-{PAPER}-{FRAME}-{ALLOC}`, for example
 * `LAX-PRT-MP-GAC-26-0037-A3-COT-FRB-ART`.
 *
 * Each part is a closed set of codes. Free text that does not map to a code gives null: a SKU is
 * never guessed.
 */

import { parseStockCode } from "./stock-code.js";

export const PRINT_SIZE_CODES = ["A4", "A3", "A2", "A1"] as const;
export const PRINT_PAPER_CODES = ["COT", "BAR", "HAH", "MUN"] as const;
export const PRINT_FRAME_CODES = ["UNF", "FRB", "FRW", "FRN"] as const;
/** Who the print is allocated to, which decides royalty treatment. */
export const PRINT_ALLOCATION_CODES = ["ART", "COL", "LAX"] as const;

export type PrintSizeCode = (typeof PRINT_SIZE_CODES)[number];
export type PrintPaperCode = (typeof PRINT_PAPER_CODES)[number];
export type PrintFrameCode = (typeof PRINT_FRAME_CODES)[number];
export type PrintAllocationCode = (typeof PRINT_ALLOCATION_CODES)[number];

export type PrintSkuParts = {
  /** The print group's stock code, for example `LAX-PRT-MP-GAC-26-0037`. */
  groupCode: string;
  size: PrintSizeCode;
  paper: PrintPaperCode;
  frame: PrintFrameCode;
  allocation: PrintAllocationCode;
};

function isOneOf<T extends string>(codes: readonly T[], value: string): value is T {
  return (codes as readonly string[]).includes(value);
}

/** How the shop records who a print is allocated to (`shop_edition.allocation`). */
export type ShopPrintAllocation = "original_buyer_entitlement" | "artist" | "lax";

const ALLOCATION_CODE: Record<ShopPrintAllocation, PrintAllocationCode> = {
  original_buyer_entitlement: "COL",
  artist: "ART",
  lax: "LAX",
};

/**
 * The SKU's `ALLOC` code for a shop print: the buyer of the original (the collector) is `COL`, the
 * artist `ART`, LAX `LAX`. The same for limited and open editions. An open edition print LAX holds
 * for a collector who has not bought the original yet is LAX's, so it is `LAX`.
 */
export function printAllocationCode(allocation: ShopPrintAllocation): PrintAllocationCode {
  return ALLOCATION_CODE[allocation];
}

export const isPrintSizeCode = (value: string): value is PrintSizeCode =>
  isOneOf(PRINT_SIZE_CODES, value);
export const isPrintPaperCode = (value: string): value is PrintPaperCode =>
  isOneOf(PRINT_PAPER_CODES, value);
export const isPrintFrameCode = (value: string): value is PrintFrameCode =>
  isOneOf(PRINT_FRAME_CODES, value);
export const isPrintAllocationCode = (value: string): value is PrintAllocationCode =>
  isOneOf(PRINT_ALLOCATION_CODES, value);

/** The catalogue frames (`shop_framing_option.frame`) and the SKU frame code each is sold under. */
const CATALOGUE_FRAME_CODES: Readonly<Record<string, PrintFrameCode>> = {
  black_wood: "FRB",
  white_wood: "FRW",
  natural_oak: "FRN",
};

/** The SKU frame code of a catalogue frame (`shop_framing_option.frame`), or null for none. */
export function catalogueFrameSkuCode(frame: string): PrintFrameCode | null {
  return CATALOGUE_FRAME_CODES[frame] ?? null;
}

/**
 * The SKU frame code of a print that leaves without a catalogue frame: the listing's own frame
 * code (`print_frame`) whatever its framing mode, else unframed (`UNF`) for a blank or "unframed"
 * listing. An edition the artist framed is described in words, so it has no code to guess (null).
 * The one rule for both the SKUs the order mirror sells and the frames the catalogue migration
 * seeds in `Frames_Offered`.
 */
export function listingFrameSkuCode(input: {
  printFrame: string | null;
  framedByArtist: boolean;
}): PrintFrameCode | null {
  const listed = (input.printFrame ?? "").trim().toUpperCase();
  if (isPrintFrameCode(listed)) return listed;
  if (input.framedByArtist) return null;
  return listed === "" || listed === "UNFRAMED" ? "UNF" : null;
}

/**
 * The SKU for a print, or null when the group code is not a print stock code or any part is not
 * an allowed code. Legacy `PRI` group codes are read and written as `PRT`.
 */
export function buildPrintSku(parts: {
  groupCode: string;
  size: string;
  paper: string;
  frame: string;
  allocation: string;
}): string | null {
  const group = parseStockCode(parts.groupCode);
  if (!group || group.kind !== "print") return null;
  if (!isPrintSizeCode(parts.size)) return null;
  if (!isPrintPaperCode(parts.paper)) return null;
  if (!isPrintFrameCode(parts.frame)) return null;
  if (!isPrintAllocationCode(parts.allocation)) return null;
  const year = String(group.year).padStart(2, "0");
  const number = String(group.number).padStart(4, "0");
  return `LAX-PRT-${group.artist}-${group.second}-${year}-${number}-${parts.size}-${parts.paper}-${parts.frame}-${parts.allocation}`;
}

const SKU_PATTERN = new RegExp(
  `^(LAX-PRT-[A-Z0-9]{1,6}-[A-Z0-9]{1,6}-\\d{2}-\\d{4})-(${PRINT_SIZE_CODES.join("|")})-(${PRINT_PAPER_CODES.join("|")})-(${PRINT_FRAME_CODES.join("|")})-(${PRINT_ALLOCATION_CODES.join("|")})$`,
);

/** Reads a SKU back into its parts, or null when it is not in the print SKU shape. */
export function parsePrintSku(value: string): PrintSkuParts | null {
  const match = SKU_PATTERN.exec(value);
  if (!match) return null;
  const [, groupCode, size, paper, frame, allocation] = match;
  if (!parseStockCode(groupCode as string)) return null;
  return {
    groupCode: groupCode as string,
    size: size as PrintSizeCode,
    paper: paper as PrintPaperCode,
    frame: frame as PrintFrameCode,
    allocation: allocation as PrintAllocationCode,
  };
}

/**
 * The edition label set at fulfilment, for example `ED 07/25`: the print's number over the run
 * size, each as two digits. Null when either is not a whole number from 1 to 99, or the number is
 * past the run size.
 */
export function formatEditionLabel(editionNumber: number, runSize: number): string | null {
  const whole = (n: number) => Number.isInteger(n) && n >= 1 && n <= 99;
  if (!whole(editionNumber) || !whole(runSize) || editionNumber > runSize) return null;
  const two = (n: number) => String(n).padStart(2, "0");
  return `ED ${two(editionNumber)}/${two(runSize)}`;
}

/**
 * The edition identifier for any run size: `ED ##/TOTAL`, the same as `formatEditionLabel` up to
 * 99 (`ED 07/25`). Above 99 both numbers are padded to the digits of the run size, so the label
 * keeps one width across the run (`ED 007/120`, `ED 120/120`). Null when either is not a whole
 * number from 1, or the number is past the run size.
 *
 * The form above 99 is an assumed default pending owner answer (design 9.10): the design has no
 * answer for runs over 99 yet, so nothing may print it on a label or QR until the owners confirm it.
 *
 * `formatEditionLabel` keeps returning null above 99 until its callers move to this form.
 */
export function formatEditionIdentifier(editionNumber: number, runSize: number): string | null {
  const whole = (n: number) => Number.isSafeInteger(n) && n >= 1;
  if (!whole(editionNumber) || !whole(runSize) || editionNumber > runSize) return null;
  const width = Math.max(2, String(runSize).length);
  const pad = (n: number) => String(n).padStart(width, "0");
  return `ED ${pad(editionNumber)}/${pad(runSize)}`;
}
