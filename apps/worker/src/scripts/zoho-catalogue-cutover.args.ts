export type CatalogueCutoverArgs = {
  /** False (the default) is the dry run: it reports and writes nothing to Zoho or LAX. */
  apply: boolean;
  /** Where to write the run's report as CSV, if anywhere. */
  csv?: string;
  /** Revert only: the copy-back of Zoho's edits into LAX after the flip (4.3, "after step 9"). */
  copyBack?: boolean;
};

/**
 * `[--dry-run | --apply] [--csv <path>]` for `zoho:catalogue-master-migrate` and
 * `zoho:catalogue-master-revert`. The dry run is the default; `--apply` must be asked for, and
 * asking for both is refused.
 */
export function parseCatalogueCutoverArgs(
  argv: readonly string[],
  script: string,
): CatalogueCutoverArgs {
  const copyBackAllowed = script === "zoho:catalogue-master-revert";
  const usage = `usage: ${script} ${copyBackAllowed ? "[--copy-back] " : ""}[--dry-run | --apply] [--csv <path>]`;
  let copyBack = false;
  let dryRun = false;
  let apply = false;
  let csv: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] as string;
    if (arg === "--") continue;
    if (arg === "--dry-run") dryRun = true;
    else if (arg === "--copy-back" && copyBackAllowed) copyBack = true;
    else if (arg === "--apply") apply = true;
    else if (arg === "--csv" && argv[i + 1] !== undefined && !argv[i + 1]?.startsWith("--")) {
      csv = argv[++i];
    } else throw new Error(`unknown or incomplete option: ${arg}\n${usage}`);
  }
  if (dryRun && apply) throw new Error(`--dry-run and --apply cannot both be given\n${usage}`);
  return { apply, ...(csv === undefined ? {} : { csv }), ...(copyBack ? { copyBack } : {}) };
}
