/**
 * Production's migration ledger, as written by the approved `release` head, and what main does
 * with each release row when main is promoted.
 *
 * Release and main share migrations 0000–0127 as journals (same tag, `when` and SQL), but
 * production's ledger for them differs from main's journal in four places
 * (`PRODUCTION_LEDGER_CORRECTIONS`). Above 0127, release wrote nine rows whose stamps collide
 * with, or sit between, main's own migrations. Ledger normalisation
 * (`release-lineage-normalisation.ts`) corrects the four rows, then moves the nine rows into
 * `drizzle.__release_lineage_archive`, so the ledger ends as main's journal does at 0127. The
 * migration runner then applies main from 0128 and, for each release row marked `adopt`,
 * records main's migration without running its SQL again (`release-lineage-adoption.ts`).
 */

/** The `release` commit production runs; normalisation refuses any other head. */
export const APPROVED_RELEASE_HEAD = "9cfeb33599b8f9baec016a680a27adcdcc4ef922";

/** Last migration release and main share. The normalised ledger ends here. */
export const RELEASE_LINEAGE_BASELINE = {
  tag: "0127_user_phone_number",
  when: 1788000003000,
} as const;

/**
 * - `adopt`: main ships byte-identical SQL as `mainTag` at `mainWhen`. Production already ran
 *   it, so the runner records main's row without executing it.
 * - `archive-only`: main has no equivalent. The row stays in the archive as a record; its
 *   effect is already in production data.
 */
export type ReleaseRowDisposition =
  | { kind: "adopt"; mainTag: string; mainWhen: number }
  | { kind: "archive-only"; reason: string };

export type ApprovedReleaseRow = {
  releaseTag: string;
  /** Journal `when` of the release migration: the row's `created_at` in production. */
  releaseWhen: number;
  /** SHA-256 of the release SQL file: the row's `hash` in production. */
  sha256: string;
  disposition: ReleaseRowDisposition;
};

export const APPROVED_RELEASE_ROWS: readonly ApprovedReleaseRow[] = [
  {
    releaseTag: "0128_marketing_attribution",
    releaseWhen: 1788000004000,
    sha256: "c10eacdb728a9533167177da9302f9dc517e7c2d4428310529e1d14ed20f7147",
    disposition: { kind: "adopt", mainTag: "0135_marketing_attribution", mainWhen: 1788000011000 },
  },
  {
    releaseTag: "0129_user_category_interests",
    releaseWhen: 1788000005000,
    sha256: "cbfb7f39eea0952a960393dd2aa18ce84e4d051a0eb552e2187966983aef7f41",
    disposition: {
      kind: "adopt",
      mainTag: "0137_user_category_interests",
      mainWhen: 1788000013000,
    },
  },
  {
    releaseTag: "0130_buyer_interest_categories",
    releaseWhen: 1788000006000,
    sha256: "110ea13fa93d4f4d4ae37d855ed38023b0cebcf6c773ece10d9ebdd33a6b99bd",
    disposition: {
      kind: "adopt",
      mainTag: "0138_buyer_interest_categories",
      mainWhen: 1788000014000,
    },
  },
  {
    releaseTag: "0131_complete_buyer_interest_categories",
    releaseWhen: 1788000007000,
    sha256: "4bc0f27d388a0619ae7d9a262902921983d108c6e516a71be8880f76aef89756",
    disposition: {
      kind: "adopt",
      mainTag: "0139_complete_buyer_interest_categories",
      mainWhen: 1788000015000,
    },
  },
  {
    releaseTag: "0132_atg_sync_links",
    releaseWhen: 1788000007500,
    sha256: "df070d5680416cb82bb064826d55fdcb386075b1fa9ea3f467c3d29bea72dc95",
    disposition: { kind: "adopt", mainTag: "0131a_atg_sync_links", mainWhen: 1788000007500 },
  },
  {
    releaseTag: "0133_two_factor_lockout_columns",
    releaseWhen: 1788000008000,
    sha256: "f33d8209b0549e0bee5de6806a5638881d7aabbd7a9198d85852a30415eee35c",
    disposition: {
      kind: "adopt",
      mainTag: "0222_two_factor_lockout_columns",
      mainWhen: 1794556800000,
    },
  },
  {
    releaseTag: "0134_atg_sale_settings",
    releaseWhen: 1795593600000,
    sha256: "b696fed93e0dba62e8f8c1f4ec69a2b55ac96e8fc34ebe58d1470a2df9e68488",
    disposition: { kind: "adopt", mainTag: "0234_atg_sale_settings", mainWhen: 1795593600000 },
  },
  {
    releaseTag: "0135_payment_refund_notify_skip_backlog",
    releaseWhen: 1795593660000,
    sha256: "c37a7db14400dd075422624c03a85621db8e9fc3fa2230b440c03d7211a00a38",
    disposition: {
      kind: "archive-only",
      reason:
        "Moved the refund notice projector past refunds recorded while it was stalled. Main reads the same projector_state row, so the effect carries over.",
    },
  },
  {
    releaseTag: "0136_atg_white_label_sale_link",
    releaseWhen: 1795593720000,
    sha256: "f2015a09e70b364d822ee60e1227450e21e2932f7fa3175bd415767faac03e6f",
    disposition: {
      kind: "adopt",
      mainTag: "0234a_atg_white_label_sale_link",
      mainWhen: 1795593720000,
    },
  },
];

/** A schema object that must already exist before a `record` correction is planned. */
export type RequiredObject =
  | { kind: "table"; name: string }
  | { kind: "index"; name: string }
  | { kind: "constraint"; table: string; name: string; type: "check" | "foreign-key" };

/**
 * How production's ledger differs from main's journal for a migration both branches ship.
 * Production's schema is the same; only the ledger row differs. Each correction is pinned by
 * stamp and hash, so anything else in the ledger still refuses.
 *
 * - `restamp`: production ran the SQL and recorded it at `productionWhen`; main re-stamped the
 *   migration to `mainWhen` afterwards.
 * - `rehash`: production recorded the original file at `when`; main edited the file since
 *   (the hash changed, the schema effect did not).
 * - `record`: production never wrote a ledger row, but the objects the SQL creates exist.
 */
export type ProductionLedgerCorrection =
  | {
      kind: "restamp";
      tag: string;
      reason: string;
      hash: string;
      productionWhen: number;
      mainWhen: number;
    }
  | {
      kind: "rehash";
      tag: string;
      reason: string;
      when: number;
      productionHash: string;
      mainHash: string;
    }
  | {
      kind: "record";
      tag: string;
      reason: string;
      when: number;
      hash: string;
      requiredObjects: readonly RequiredObject[];
    };

export const PRODUCTION_LEDGER_CORRECTIONS: readonly ProductionLedgerCorrection[] = [
  {
    kind: "record",
    tag: "0055_buyer_agent_unique_and_placed_via_check",
    reason:
      "Release's migrator compares only the last applied stamp, so it never wrote this row; the objects exist.",
    when: 1781100000000,
    hash: "fa04e4d0d155f97fe39d1047363833697356044f5d571b78f00efeffbb7728b1",
    requiredObjects: [
      { kind: "constraint", table: "bid", name: "bid_placed_via_check", type: "check" },
      // Not buyer_agent_auth_entity_user_active_idx: 0048 creates it too, so it proves nothing.
      { kind: "index", name: "buyer_agent_auth_active_uidx" },
    ],
  },
  {
    kind: "restamp",
    tag: "0069_kyc_veriff",
    reason: "Production ran it at 1782500000000; main re-stamped the same SQL to 1782450000000.",
    hash: "13c976786ff309f2cb4caf5ff410bd333493b692a682ccf76e2160cb75442cd8",
    productionWhen: 1782500000000,
    mainWhen: 1782450000000,
  },
  {
    kind: "record",
    tag: "0077_saved_search",
    reason:
      "Release's migrator compares only the last applied stamp, so it never wrote this row; the objects exist.",
    when: 1783250000000,
    hash: "1369fe620c4ae839efe0326241e503491abc171a092712295d3428983582075c",
    requiredObjects: [
      { kind: "table", name: "saved_search" },
      { kind: "index", name: "saved_search_user_id_idx" },
      {
        kind: "constraint",
        table: "saved_search",
        name: "saved_search_user_id_user_id_fk",
        type: "foreign-key",
      },
    ],
  },
  {
    kind: "rehash",
    tag: "0098_onsite_event_platform",
    reason:
      "Production ran the original file; main later changed only a gala label in seed data, which 0110 fixes in production.",
    when: 1785300000000,
    productionHash: "97170cf7d0e6a6c280c694e2c137e71bb2d7eb992de95d2ac3ac87225d812c14",
    mainHash: "45163add35adbdb56883a553ef30def7500c3064a48a4a995545a5e1e75876aa",
  },
];

/** A correction as stored: the ledger row before and after. `original*` is null for a `record`. */
export type CorrectionTransition = {
  originalCreatedAt: number | null;
  originalHash: string | null;
  newCreatedAt: number;
  newHash: string;
};

export function correctionTransition(correction: ProductionLedgerCorrection): CorrectionTransition {
  switch (correction.kind) {
    case "restamp":
      return {
        originalCreatedAt: correction.productionWhen,
        originalHash: correction.hash,
        newCreatedAt: correction.mainWhen,
        newHash: correction.hash,
      };
    case "rehash":
      return {
        originalCreatedAt: correction.when,
        originalHash: correction.productionHash,
        newCreatedAt: correction.when,
        newHash: correction.mainHash,
      };
    case "record":
      return {
        originalCreatedAt: null,
        originalHash: null,
        newCreatedAt: correction.when,
        newHash: correction.hash,
      };
  }
}

/** Stable key for a required object, shared by the planner and the catalog adapter. */
export function requiredObjectKey(object: RequiredObject): string {
  return object.kind === "constraint"
    ? `constraint:${object.table}.${object.name}`
    : `${object.kind}:${object.name}`;
}

export type ReleaseLineageAdoption = {
  releaseTag: string;
  releaseWhen: number;
  mainTag: string;
  mainWhen: number;
  sha256: string;
};

/**
 * The explicit allow-list of main migrations the runner may record without executing, and only
 * when the archive holds the release row with the same hash.
 */
export const RELEASE_LINEAGE_ADOPTIONS: readonly ReleaseLineageAdoption[] =
  APPROVED_RELEASE_ROWS.flatMap((row) =>
    row.disposition.kind === "adopt"
      ? [
          {
            releaseTag: row.releaseTag,
            releaseWhen: row.releaseWhen,
            mainTag: row.disposition.mainTag,
            mainWhen: row.disposition.mainWhen,
            sha256: row.sha256,
          },
        ]
      : [],
  );

export function assertApprovedReleaseHead(headSha: string): void {
  if (headSha !== APPROVED_RELEASE_HEAD) {
    throw new Error(
      `Release head ${headSha} is not the approved head ${APPROVED_RELEASE_HEAD}; normalisation is fail-closed. Review the release journal and update release-lineage-mapping.ts first.`,
    );
  }
}
