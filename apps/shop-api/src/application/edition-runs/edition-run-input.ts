import type {
  AdminEditionFacts,
  AdminMainRunInput,
  AdminNewRunInput,
  AdminProofsKept,
  AdminStockBatchInput,
} from "@auction/shop-contracts";
import type {
  Certificate,
  EditionFacts,
  MainRunSpec,
  ProofsKept,
  Publisher,
} from "@auction/shop-domain";
import { ShopDomainError, openRatioFromArtistPct } from "@auction/shop-domain";

/** What a new run is recorded with: the run, its proofs kept and, when known, its facts. */
export type NewRunCommand = {
  spec: MainRunSpec;
  proofsKept: ProofsKept;
  facts: { facts: Omit<EditionFacts, "confirmed">; confirmed: boolean } | null;
  firstBatch: StockBatchCommand | null;
};

export type StockBatchCommand = {
  /** How many prints; the run's ratio apportions them (apportionOpenPrints). */
  quantity: number;
  custodyStatus: "unprinted" | "stored";
  storageLocation: string | null;
};

export const NO_PROOFS_KEPT: ProofsKept = { ap: 0, pp: 0, hc: 0, bat: 0 };

/** Which run types each optional run field belongs to; any other type refuses it. */
const RUN_FIELDS_BY_TYPE = {
  size: ["custom_limited"],
  allocation: ["custom_limited"],
  ratio: ["open"],
  defaultArtistPct: ["open"],
} as const satisfies Record<string, readonly AdminMainRunInput["type"][]>;

const RUN_TYPE_NAMES: Record<AdminMainRunInput["type"], string> = {
  lax_standard: "A LAX standard run",
  custom_limited: "A custom limited run",
  open: "An open edition",
};

/**
 * The run staff chose, in the shop domain's terms. Whether buyer prints are allowed follows the
 * original the artwork is linked to, which the caller knows and staff never type. The request
 * schema is one flat object (see AdminMainRunInputSchema), so the fields each type needs are
 * checked here.
 */
export function mainRunSpec(input: AdminMainRunInput, linkedToOriginal: boolean): MainRunSpec {
  const fields = input as Partial<{
    size: number;
    allocation: { buyer: number; artist: number; lax: number };
    ratio: { buyer: number; artist: number; lax: number };
    defaultArtistPct: number;
  }>;
  const stray = (Object.keys(RUN_FIELDS_BY_TYPE) as (keyof typeof RUN_FIELDS_BY_TYPE)[]).filter(
    (field) =>
      fields[field] !== undefined &&
      !(RUN_FIELDS_BY_TYPE[field] as readonly string[]).includes(input.type),
  );
  if (stray.length > 0) {
    throw new ShopDomainError(`${RUN_TYPE_NAMES[input.type]} takes no ${stray.join(" or ")}`);
  }
  switch (input.type) {
    case "lax_standard":
      return { type: "lax_standard" };
    case "custom_limited":
      if (fields.size === undefined || !fields.allocation) {
        throw new ShopDomainError("A custom run needs its size and who holds the prints");
      }
      return {
        type: "custom_limited",
        size: fields.size,
        allocation: { ...fields.allocation },
        linkedToOriginal,
      };
    case "open":
      if (fields.ratio) return { type: "open", ratio: { ...fields.ratio } };
      // LAX Admin sent the artist's percent before open runs had a collector share.
      if (fields.defaultArtistPct !== undefined) {
        return { type: "open", ratio: openRatioFromArtistPct(fields.defaultArtistPct) };
      }
      throw new ShopDomainError("An open edition needs its ratio for new stock");
  }
}

function certificate(input: AdminEditionFacts["certificate"]): Certificate {
  if (input.kind === "none") return { kind: "none" };
  const reason = input.numberedToMatchReason?.trim();
  return {
    kind: "included",
    issuer: input.issuer,
    form: input.form,
    arrives:
      input.arrives.kind === "with_print"
        ? { kind: "with_print" }
        : { kind: "separately", withinWeeks: input.arrives.withinWeeks },
    numberedToMatch: input.numberedToMatch,
    ...(reason ? { numberedToMatchReason: reason } : {}),
    ...(input.authority
      ? {
          authority: {
            givenBy: input.authority.givenBy,
            datedOn: input.authority.datedOn,
            reference: input.authority.reference.trim(),
          },
        }
      : {}),
  };
}

function publisher(input: NonNullable<AdminEditionFacts["publishedBy"]>): Publisher {
  return input.kind === "named" ? { kind: "named", name: input.name.trim() } : { kind: input.kind };
}

/** The facts as the domain checks and describes them, without who confirmed them. */
export function editionFactsInput(input: AdminEditionFacts): Omit<EditionFacts, "confirmed"> {
  return {
    numbering: input.numbering,
    signature: { ...input.signature },
    certificate: certificate(input.certificate),
    stamp: input.stamp ?? "none",
    printedBy: input.printedBy?.trim() || null,
    publishedBy: input.publishedBy ? publisher(input.publishedBy) : null,
  };
}

/**
 * A batch as staff asked for it: how many prints. LAX Admin from before the cumulative
 * apportionment sent the split instead; its total is taken and apportioned like any other batch,
 * so no batch can step off the ratio.
 */
export function stockBatchCommand(input: AdminStockBatchInput): StockBatchCommand {
  const legacy = [input.buyerCount, input.artistCount, input.laxCount];
  const quantity = input.quantity ?? legacy.reduce<number>((sum, count) => sum + (count ?? 0), 0);
  if (input.quantity !== undefined && legacy.some((count) => count !== undefined)) {
    throw new ShopDomainError("Give how many prints; the run's ratio decides who holds them");
  }
  return {
    quantity,
    custodyStatus: input.custody,
    storageLocation: input.custody === "stored" ? input.storageLocation?.trim() || null : null,
  };
}

export function proofsKeptInput(input: AdminProofsKept | undefined): ProofsKept {
  return input ? { ...input } : { ...NO_PROOFS_KEPT };
}

/** Everything recorded with a new run except the run itself, which depends on the artwork. */
export function newRunCommand(input: AdminNewRunInput): Omit<NewRunCommand, "spec"> {
  return {
    proofsKept: proofsKeptInput(input.proofsKept),
    facts: input.facts
      ? { facts: editionFactsInput(input.facts), confirmed: input.factsConfirmed ?? false }
      : null,
    firstBatch: input.firstBatch ? stockBatchCommand(input.firstBatch) : null,
  };
}
