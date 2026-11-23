import {
  type PrintAllocationCode,
  type PrintFrameCode,
  type PrintPaperCode,
  type PrintSizeCode,
  buildPrintSku,
  formatEditionLabel,
  isPrintFrameCode,
  isPrintPaperCode,
  isPrintSizeCode,
  printAllocationCode,
} from "@auction/artwork-register-contracts";
import type { CrmFieldValue } from "../../crm/crm-gateway.js";
import type { DispatchFacts, FramingFacts, PrintLineFacts, RunSales } from "./order-facts.js";

/** Fields to write, keyed by Zoho API name. A lookup is `{ id }`. */
export type ZohoFields = Record<string, CrmFieldValue>;

/** A record as Zoho holds it now: lookups read back as the bare id. */
export type ZohoRecordState = { id: string; fields: Record<string, unknown> };

export type PrintSku = {
  sku: string;
  size: PrintSizeCode;
  paper: PrintPaperCode;
  frame: PrintFrameCode;
  allocation: PrintAllocationCode;
};

export type SkuResult = { ok: true; value: PrintSku } | { ok: false; reason: string };

/** The catalogue frames (shop_framing_option.frame) and the SKU code each is sold under. */
const FRAMING_FRAME: Record<string, PrintFrameCode> = {
  black_wood: "FRB",
  white_wood: "FRW",
  natural_oak: "FRN",
};

/** The SKU frame code of a catalogue frame (`shop_framing_option.frame`), or null for none. */
export function catalogueFrameCode(frame: string): PrintFrameCode | null {
  return FRAMING_FRAME[frame] ?? null;
}

/** Paper names staff write, matched as words; one match only, or the paper is not known. */
const PAPER_NAMES: [RegExp, PrintPaperCode][] = [
  [/\bcotton\b/i, "COT"],
  [/\bbaryta\b/i, "BAR"],
  [/\bhahnem(u|ü|ue)hle\b/i, "HAH"],
  [/\bmunken\b/i, "MUN"],
];

/** "A3" or "A3 (29.7 × 42 cm)": the sheet's ISO size, when it leads the text. */
export function sizeCodeOf(text: string | null): PrintSizeCode | null {
  const lead = /^\s*(A\d)\b/i.exec(text ?? "")?.[1]?.toUpperCase();
  return lead && isPrintSizeCode(lead) ? lead : null;
}

/** The paper's code, written as the code itself or as one paper's name. */
export function paperCodeOf(text: string | null): PrintPaperCode | null {
  const value = (text ?? "").trim();
  if (isPrintPaperCode(value.toUpperCase())) return value.toUpperCase() as PrintPaperCode;
  const matches = PAPER_NAMES.filter(([pattern]) => pattern.test(value));
  return matches.length === 1 ? (matches[0] as [RegExp, PrintPaperCode])[1] : null;
}

/**
 * The frame the print leaves in: the catalogue frame sold with it, else the listing's frame code,
 * else unframed. An edition the artist framed is described in words, so it has no code to guess.
 */
export function frameCodeOf(line: PrintLineFacts): PrintFrameCode | null {
  if (line.framing && !line.framing.released) return FRAMING_FRAME[line.framing.frame] ?? null;
  const listed = (line.printFrame ?? "").trim().toUpperCase();
  if (isPrintFrameCode(listed)) return listed;
  if (line.framedByArtist) return null;
  return listed === "" || listed === "UNFRAMED" ? "UNF" : null;
}

/** The print's SKU in its group, or why it cannot be worked out. A SKU is never guessed. */
export function printSkuOf(line: PrintLineFacts, groupCode: string): SkuResult {
  const size = sizeCodeOf(line.printSize);
  if (!size) return { ok: false, reason: `print size "${line.printSize ?? ""}" has no SKU code` };
  const paper = paperCodeOf(line.printPaper);
  if (!paper) return { ok: false, reason: `paper "${line.printPaper ?? ""}" has no SKU code` };
  const frame = frameCodeOf(line);
  if (!frame) return { ok: false, reason: "the frame has no SKU code" };
  const allocation = printAllocationCode(line.allocation);
  const sku = buildPrintSku({ groupCode, size, paper, frame, allocation });
  if (!sku) return { ok: false, reason: `group code ${groupCode} is not a print code` };
  return { ok: true, value: { sku, size, paper, frame, allocation } };
}

/** The edition label on the print, "ED 07/25" for a numbered print, else its label at payment. */
export function editionAssigned(line: PrintLineFacts): string | null {
  if (line.editionType === "Numbered" && line.editionNumber !== null && line.runSize !== null) {
    const label = formatEditionLabel(line.editionNumber, line.runSize);
    if (label) return label;
  }
  return line.printLabel?.trim() || null;
}

/**
 * What left in the parcel, one entry per print: its SKU and the edition it carries, such as
 * "LAX-PRT-…-A3-HAH-UNF-COL ED 07/25". Null when the order has no print to list.
 */
export function parcelPrints(
  prints: readonly { sku: string; edition: string | null }[],
): string | null {
  const entries = prints.map(({ sku, edition }) => (edition ? `${sku} ${edition}` : sku));
  return entries.length > 0 ? entries.join("; ") : null;
}

export function wantedPrintSku(
  sku: PrintSku,
  line: PrintLineFacts,
  /** The group's Print_Products record; null only in a dry run before the group is mirrored. */
  printProductId: string | null,
): ZohoFields {
  return {
    SKU: sku.sku,
    Linked_Print_Product_Group: printProductId ? { id: printProductId } : null,
    Size: sku.size,
    Paper: sku.paper,
    Frame: sku.frame,
    Allocation_Bucket: sku.allocation,
    Edition_Type: line.editionType,
  };
}

/** The framing job's reference: the order, then the framing line it is the work for. */
export function framingJobRef(orderReference: string, framing: FramingFacts): string {
  return `${orderReference}/${framing.lineId}`;
}

const LABELS: Record<string, string> = {
  black_wood: "black wood frame",
  white_wood: "white wood frame",
  natural_oak: "natural oak frame",
  window_conservation: "conservation window mount",
  float_conservation: "conservation float mount",
  uv_acrylic: "UV acrylic glazing",
  d_rings_cord: "D-rings and cord",
};

/** What the framer needs, in one line: the option, its parts, the lead time and the due date. */
export function framingSpec(framing: FramingFacts): string {
  const parts = [framing.frame, framing.mount, framing.glazing, framing.hanging].map(
    (part) => LABELS[part] ?? part,
  );
  const lead =
    framing.leadTimeMinDays === framing.leadTimeMaxDays
      ? `${framing.leadTimeMinDays}`
      : `${framing.leadTimeMinDays}-${framing.leadTimeMaxDays}`;
  const due = framing.dueAt ? `; due ${framing.dueAt.toISOString().slice(0, 10)}` : "";
  return `${framing.name}: ${parts.join(", ")}; lead time ${lead} working days${due}`;
}

/** Zoho's framing statuses in the order the work moves through them. */
const FRAMING_RANK: Record<string, number> = {
  Queued: 1,
  "Awaiting Materials": 2,
  "In Progress": 2,
  Framed: 3,
  "QC Pending": 4,
  "Rework Required": 4,
  "QC Passed": 5,
  Complete: 6,
  "Not Required": 7,
};

const FRAMING_STATUS: Record<NonNullable<FramingFacts["taskStatus"]>, string> = {
  queued: "Queued",
  framing: "In Progress",
  framed: "Framed",
  completed: "Complete",
  cancelled: "Not Required",
};

/** The framing job's status in Zoho; a frame refunded or cancelled is no longer required. */
export function framingStatusOf(framing: FramingFacts, printReleased: boolean): string {
  if (framing.released || printReleased) return "Not Required";
  return FRAMING_STATUS[framing.taskStatus ?? "queued"];
}

/** Zoho's dispatch statuses in the order a parcel moves through them. */
const DISPATCH_RANK: Record<string, number> = {
  "Pack Prep": 1,
  Ready: 2,
  Dispatched: 3,
  "In Transit": 4,
  Delivered: 5,
};

/** Each status picklist LAX moves forward, by the name a caller asks for it with. */
const STATUS_RANKS = { framing: FRAMING_RANK, dispatch: DISPATCH_RANK } as const;

export type StatusRank = keyof typeof STATUS_RANKS;

/** A status field LAX only moves forward, ranked by one of the picklists above. */
export type ForwardOnlyStatus = { field: string; rank: StatusRank };

/** A field Zoho holds no value in; an unset picklist reads back as "-None-". */
const isUnset = (value: unknown): boolean =>
  value === null || value === undefined || String(value).trim() === "" || value === "-None-";

/**
 * True when Zoho holds a status LAX does not rank, such as one staff added to the picklist. LAX
 * leaves such a status alone, since it cannot tell whether moving it would be forward or back.
 */
export function holdsUnrankedStatus(
  current: ZohoRecordState | null,
  status: ForwardOnlyStatus,
): boolean {
  const held = current?.fields[status.field];
  return !isUnset(held) && STATUS_RANKS[status.rank][String(held)] === undefined;
}

function heldRank(current: ZohoRecordState, status: ForwardOnlyStatus): number {
  const held = current.fields[status.field];
  if (isUnset(held)) return 0;
  return STATUS_RANKS[status.rank][String(held)] ?? Number.POSITIVE_INFINITY;
}

/**
 * The dispatch status in Zoho, or null while there is nothing to dispatch: before any print is
 * picked, for an order kept in LAX storage, and for a cancelled fulfilment.
 */
export function dispatchStatusOf(
  fulfilment: DispatchFacts,
  anyPackConfirmed: boolean,
): string | null {
  switch (fulfilment.status) {
    case "pending_production":
    case "in_production":
      return anyPackConfirmed ? "Pack Prep" : null;
    case "awaiting_dispatch":
    case "ready_for_collection":
      return "Ready";
    case "in_transit":
      return "Dispatched";
    case "delivered":
    case "collected":
      return "Delivered";
    default:
      return null;
  }
}

/** The main run's prints sold, paid and not released, whoever held them. */
export function printsSold(sales: RunSales): number {
  return sales.collector + sales.artist + sales.lax;
}

/**
 * The group's Print_Products fields. Zoho, the catalogue master, holds `Print_Sold` there as a
 * checkbox: ticked while any of the main run is sold, cleared when refunds leave none. The count
 * itself is on the group's ledger (`ledgerCounts`).
 */
export function groupSold(sales: RunSales): ZohoFields {
  return { Print_Sold: printsSold(sales) > 0 };
}

/**
 * A checkbox as Zoho reads it back: true only when ticked. Zoho may answer null (or nothing) for
 * a box never set, and may read a boolean back as text. Both read as the box's state, so an
 * unticked box compares equal to LAX's false and is not written again.
 */
export function checkboxValue(value: unknown): boolean {
  if (typeof value === "string") return value.trim().toLowerCase() === "true";
  return value === true;
}

/** The record with each named checkbox read as a boolean; other fields are left as read. */
export function readCheckboxes(
  state: ZohoRecordState,
  checkboxes: readonly string[],
): ZohoRecordState {
  const fields = { ...state.fields };
  for (const field of checkboxes) fields[field] = checkboxValue(fields[field]);
  return { id: state.id, fields };
}

export function ledgerCounts(
  sales: RunSales,
  options: { collectorShare: boolean } = { collectorShare: false },
): ZohoFields {
  const held = sales.heldForCollector;
  return {
    Assigned_To_Client: sales.collector,
    Assigned_To_Artist: sales.artist,
    Assigned_To_LAX: sales.lax,
    Print_Sold: printsSold(sales),
    // A held print LAX sells counts in Assigned_To_LAX and leaves Held_For_Collector.
    ...(options.collectorShare && held !== null && held !== undefined
      ? { Held_For_Collector: held }
      : {}),
  };
}

/** Zoho may read a number back as text, so values are compared as text. */
const sameValue = (wanted: CrmFieldValue, current: unknown): boolean => {
  if (current === null || current === undefined) return false;
  if (Array.isArray(wanted)) return false;
  const value =
    typeof wanted === "object" && wanted !== null && "id" in wanted ? wanted.id : wanted;
  return String(value) === String(current);
};

/** How a write treats the fields that are not plain values. */
export type WriteRules = {
  /** A status only ever moved forward. */
  status?: ForwardOnlyStatus;
  /** Fields LAX owns outright: when LAX has no value, the value Zoho holds is cleared. */
  clears?: readonly string[];
};

/**
 * The fields to write so Zoho holds what LAX wants, or null when it already does. A field LAX has
 * no value for is left alone, unless the rules say LAX owns it, when Zoho's value is cleared. A
 * status is only ever moved forward: when Zoho's status is as far along as LAX's or further (staff
 * may move it on in Zoho), or is one LAX does not rank, it is not written back.
 */
export function planWrite(
  wanted: ZohoFields,
  current: ZohoRecordState | null,
  rules: WriteRules = {},
): ZohoFields | null {
  const { status, clears = [] } = rules;
  const changed: ZohoFields = {};
  for (const [key, value] of Object.entries(wanted)) {
    if (value === null) {
      if (current && clears.includes(key) && !isUnset(current.fields[key])) changed[key] = null;
      continue;
    }
    if (!current || !sameValue(value, current.fields[key])) changed[key] = value;
  }
  if (status && current && status.field in changed) {
    const wantedRank = STATUS_RANKS[status.rank][String(changed[status.field])] ?? 0;
    if (heldRank(current, status) >= wantedRank) delete changed[status.field];
  }
  return Object.keys(changed).length > 0 ? changed : null;
}
