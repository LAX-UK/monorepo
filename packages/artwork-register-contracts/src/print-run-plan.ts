/**
 * The edition plan of a print run as Zoho holds it on `Print_Products`. One field, one meaning,
 * one unit (rule 6 of the catalogue-master design):
 *
 * - A **numbered** run has a plan in counts: `Total_Edition_Quantity` and the three
 *   `*_Allocation` fields (collector `COL`, artist `ART`, LAX `LAX`). They add up to the total.
 * - An **open** run has a ratio in whole-number parts: `Open_Ratio_Collector`,
 *   `Open_Ratio_Artist`, `Open_Ratio_LAX` (default 10 / 10 / 4). They divide the run's prints; they
 *   are not counts, and the numbered fields stay blank.
 *
 * The two are separate types so a count can never be read as a ratio part or the other way round.
 * The apportionment of open-run prints by the ratio is not here: it lives in the shop domain
 * (`apportionOpenPrints`, open-edition collector share) and only reads the ratio.
 */

export const EDITION_TYPES = ["numbered", "open"] as const;
export type EditionType = (typeof EDITION_TYPES)[number];

/** The `Edition_Type` picklist values in Zoho. */
export const ZOHO_EDITION_TYPE_VALUES = {
  numbered: "Numbered",
  open: "Open",
} as const satisfies Record<EditionType, string>;

export function editionTypeFromZoho(value: string | null | undefined): EditionType | null {
  const trimmed = value?.trim() ?? "";
  return EDITION_TYPES.find((type) => ZOHO_EDITION_TYPE_VALUES[type] === trimmed) ?? null;
}

/** The plan of a numbered run, as counts. */
export type NumberedPlanFields = {
  totalEditionQuantity: number;
  collectorAllocation: number;
  artistAllocation: number;
  laxAllocation: number;
};

/** The ratio of an open run, as whole-number parts. Not counts. */
export type OpenRatioFields = {
  collector: number;
  artist: number;
  lax: number;
};

export const DEFAULT_OPEN_RATIO_FIELDS: OpenRatioFields = { collector: 10, artist: 10, lax: 4 };

export type PrintRunPlan =
  | { editionType: "numbered"; plan: NumberedPlanFields }
  | { editionType: "open"; ratio: OpenRatioFields };

/** The edition fields of a `Print_Products` record exactly as Zoho sends them. */
export type ZohoEditionFields = {
  editionType: string | null;
  totalEditionQuantity: number | null;
  collectorAllocation: number | null;
  artistAllocation: number | null;
  laxAllocation: number | null;
  openRatioCollector: number | null;
  openRatioArtist: number | null;
  openRatioLax: number | null;
};

/** The Zoho API name of each edition field. */
export const EDITION_FIELD_API_NAMES = {
  editionType: "Edition_Type",
  totalEditionQuantity: "Total_Edition_Quantity",
  collectorAllocation: "Collector_Allocation",
  artistAllocation: "Artist_Allocation",
  laxAllocation: "LAX_Allocation",
  openRatioCollector: "Open_Ratio_Collector",
  openRatioArtist: "Open_Ratio_Artist",
  openRatioLax: "Open_Ratio_LAX",
} as const satisfies Record<keyof ZohoEditionFields, string>;

const NUMBERED_KEYS = [
  "totalEditionQuantity",
  "collectorAllocation",
  "artistAllocation",
  "laxAllocation",
] as const satisfies readonly (keyof ZohoEditionFields)[];
const RATIO_KEYS = [
  "openRatioCollector",
  "openRatioArtist",
  "openRatioLax",
] as const satisfies readonly (keyof ZohoEditionFields)[];

export const PLAN_PROBLEMS = [
  "unknown_edition_type",
  "numbered_plan_missing",
  "numbered_plan_not_whole",
  "allocations_do_not_add_up",
  "open_plan_filled",
  "open_ratio_invalid",
  "open_ratio_all_zero",
] as const;
export type PlanProblem = (typeof PLAN_PROBLEMS)[number];

export type PlanFinding = { field: keyof ZohoEditionFields; problem: PlanProblem };

const isWholeAtLeastZero = (value: number) => Number.isInteger(value) && value >= 0;

function numberedFindings(fields: ZohoEditionFields): PlanFinding[] {
  const findings: PlanFinding[] = [];
  for (const key of NUMBERED_KEYS) {
    const value = fields[key];
    if (value === null) findings.push({ field: key, problem: "numbered_plan_missing" });
    else if (!isWholeAtLeastZero(value)) {
      findings.push({ field: key, problem: "numbered_plan_not_whole" });
    }
  }
  if (findings.length > 0) return findings;
  const { totalEditionQuantity, collectorAllocation, artistAllocation, laxAllocation } =
    fields as Record<(typeof NUMBERED_KEYS)[number], number>;
  if (collectorAllocation + artistAllocation + laxAllocation !== totalEditionQuantity) {
    findings.push({ field: "totalEditionQuantity", problem: "allocations_do_not_add_up" });
  }
  return findings;
}

function openFindings(fields: ZohoEditionFields): PlanFinding[] {
  const findings: PlanFinding[] = NUMBERED_KEYS.filter((key) => fields[key] !== null).map(
    (key) => ({ field: key, problem: "open_plan_filled" as const }),
  );
  let invalid = false;
  for (const key of RATIO_KEYS) {
    const value = fields[key];
    if (value === null || !isWholeAtLeastZero(value)) {
      findings.push({ field: key, problem: "open_ratio_invalid" });
      invalid = true;
    }
  }
  if (!invalid && RATIO_KEYS.every((key) => fields[key] === 0)) {
    findings.push({ field: "openRatioCollector", problem: "open_ratio_all_zero" });
  }
  return findings;
}

/**
 * What is wrong with the edition fields on their own (before any LAX limit is applied). Empty
 * when they form a valid plan. A numbered run needs a whole-number total and allocations that add
 * up; an open run needs its numbered fields blank and three whole, non-negative parts that are not
 * all 0.
 */
export function planFindings(fields: ZohoEditionFields): PlanFinding[] {
  const type = editionTypeFromZoho(fields.editionType);
  if (type === null) return [{ field: "editionType", problem: "unknown_edition_type" }];
  return type === "numbered" ? numberedFindings(fields) : openFindings(fields);
}

/** The plan the edition fields describe, or null when `planFindings` reports any problem. */
export function printRunPlanOf(fields: ZohoEditionFields): PrintRunPlan | null {
  if (planFindings(fields).length > 0) return null;
  if (editionTypeFromZoho(fields.editionType) === "numbered") {
    return {
      editionType: "numbered",
      plan: {
        totalEditionQuantity: fields.totalEditionQuantity as number,
        collectorAllocation: fields.collectorAllocation as number,
        artistAllocation: fields.artistAllocation as number,
        laxAllocation: fields.laxAllocation as number,
      },
    };
  }
  return {
    editionType: "open",
    ratio: {
      collector: fields.openRatioCollector as number,
      artist: fields.openRatioArtist as number,
      lax: fields.openRatioLax as number,
    },
  };
}

/**
 * The ratio in the shape the shop domain's open-edition apportionment reads (`OpenRatio`, holders
 * `buyer` / `artist` / `lax`, from the open-edition collector-share change). Only the field names
 * differ: the collector is the original's buyer.
 */
export function apportionmentRatioOf(ratio: OpenRatioFields): {
  buyer: number;
  artist: number;
  lax: number;
} {
  return { buyer: ratio.collector, artist: ratio.artist, lax: ratio.lax };
}
