import { ZohoBooksConfigError } from "../config.js";
import { ZohoValidationError, zohoFail } from "../errors.js";
import type { ZohoApi } from "./api.js";
import type { ZohoOrgConfig, ZohoOrgConfigs, ZohoOrgEnvironment } from "./org-config.js";
import {
  type ZohoProtectionOptions,
  artOrganisationAllowed,
  isArtOrganisation,
  isProductionProcess,
  protectedOrganisationMessage,
} from "./protected-organisation.js";
import { StampPolicy } from "./test-stamp.js";

/**
 * Whether the adapter may write. `dry_run` (the default) sends no create or update at all, to any
 * organisation. `test_org` and `live` both write, but only to the organisations named, each of
 * which must be configured as that mode's environment (`test_org` → a `test` organisation,
 * `live` → a `live` one), and the caller has to say which one it means: there is no way to get a
 * writing adapter by leaving something out, or to point a rehearsal at the real books.
 */
export type ZohoWriteMode =
  | { readonly mode: "dry_run" }
  | {
      readonly mode: "test_org" | "live";
      /** Books organisation ids writes may go to; each must be one of the configured ones. */
      readonly organizationIds: readonly string[];
    };

export const DRY_RUN: ZohoWriteMode = { mode: "dry_run" };

/** The only kind of organisation each writing mode may reach. */
export const WRITE_MODE_ENVIRONMENT: Readonly<Record<"test_org" | "live", ZohoOrgEnvironment>> = {
  test_org: "test",
  live: "live",
};

/**
 * The adapter's own write guard. Gateways ask `permits` before doing anything for a document, so a
 * refused write sends no request at all (not even the dependency lookups). The API it hands out
 * also refuses POST and PUT on its own, so a code path that forgot to ask still cannot write.
 */
export class WriteGate {
  private readonly allowed: ReadonlySet<string>;

  private readonly artOrganisationUsable: boolean;

  private readonly orgsById: ReadonlyMap<string, ZohoOrgConfig>;

  /** What this mode marks everything it writes with (nothing, outside `test_org`). */
  readonly stamps: StampPolicy;

  /**
   * `protection.appEnv` is the process's `APP_ENV` (left out: `development`). The Art organisation
   * is refused unless the process is production, the mode is `live` and the organisation is
   * configured `live`, whatever else the settings say.
   */
  constructor(
    readonly mode: ZohoWriteMode,
    orgs: ZohoOrgConfigs,
    protection: ZohoProtectionOptions = {},
  ) {
    this.artOrganisationUsable = false;
    this.stamps = new StampPolicy(mode.mode);
    this.orgsById = new Map(
      Object.values(orgs).flatMap((o) => (o ? [[o.organizationId, o] as const] : [])),
    );
    if (mode.mode === "dry_run") {
      this.allowed = new Set();
      return;
    }
    if (mode.mode !== "test_org" && mode.mode !== "live") {
      throw new ZohoBooksConfigError("write_mode_invalid");
    }
    const environmentOf = new Map(
      Object.values(orgs).map((o) => [o?.organizationId, o?.environment] as const),
    );
    if (mode.organizationIds.length === 0) throw new ZohoBooksConfigError("write_allow_list_empty");
    const wanted = WRITE_MODE_ENVIRONMENT[mode.mode];
    for (const id of mode.organizationIds) {
      const environment = environmentOf.get(id);
      // In production an unconfigured id keeps its own error code, Art or not.
      if (environment === undefined && isProductionProcess(protection.appEnv)) {
        throw new ZohoBooksConfigError("write_allow_list_unknown_org");
      }
      if (
        isArtOrganisation(id) &&
        !artOrganisationAllowed({ appEnv: protection.appEnv, mode: mode.mode, environment })
      ) {
        throw new ZohoBooksConfigError(
          "write_allow_list_protected_org",
          protectedOrganisationMessage("the write allow-list"),
        );
      }
      if (environment === undefined) {
        throw new ZohoBooksConfigError("write_allow_list_unknown_org");
      }
      // The mode is not a label: a test_org adapter can reach only test organisations, a live
      // one only the live organisations, whatever ids it is handed.
      if (environment !== wanted) {
        throw new ZohoBooksConfigError("write_allow_list_wrong_environment");
      }
    }
    this.allowed = new Set(mode.organizationIds);
    this.artOrganisationUsable = mode.organizationIds.some(isArtOrganisation);
  }

  permits(organizationId: string): boolean {
    // The constructor already refuses the Art organisation; checked again here so a path that got
    // an allow-list some other way still cannot write to it.
    if (isArtOrganisation(organizationId) && !this.artOrganisationUsable) return false;
    return this.allowed.has(organizationId);
  }

  /**
   * Whether a body may be sent to the organisation: in `test_org` only when it carries every mark
   * of the organisation's `testData` stamp. Independent of the code that built the body, so a path
   * that forgot to stamp is stopped here.
   */
  private marked(organizationId: string, body: unknown): boolean {
    const org = this.orgsById.get(organizationId);
    if (!org) return false;
    const choice = this.stamps.for(org);
    return choice.ok && choice.stamp.isMarked(body);
  }

  /**
   * `api` with every write to an organisation not allowed refused before it is sent, and, in
   * `test_org`, every write whose body lacks the test marks.
   */
  guard(api: ZohoApi): ZohoApi {
    const refused = () =>
      Promise.resolve(zohoFail(new ZohoValidationError({ code: "writes_disabled" })));
    const unmarked = () =>
      Promise.resolve(zohoFail(new ZohoValidationError({ code: "test_stamp_missing" })));
    return {
      get: (organizationId, path, query, options) => api.get(organizationId, path, query, options),
      getPdf: (organizationId, path, query, options) =>
        api.getPdf(organizationId, path, query, options),
      post: (organizationId, path, body, query, options) => {
        if (!this.permits(organizationId)) return refused();
        if (!this.marked(organizationId, body)) return unmarked();
        return api.post(organizationId, path, body, query, options);
      },
      put: (organizationId, path, body, query, options) => {
        if (!this.permits(organizationId)) return refused();
        if (!this.marked(organizationId, body)) return unmarked();
        return api.put(organizationId, path, body, query, options);
      },
    };
  }
}
