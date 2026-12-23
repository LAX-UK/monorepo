import type { MoneyPosition } from "./port.js";
import type { CheckSummary, StepOutcome } from "./summary.js";

const cell = (value: string | number | boolean | null | undefined): string =>
  String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");

const pence = (n: number): string => (n > 0 ? `+${n}` : `${n}`);

function position(p: MoneyPosition | undefined): string {
  return p ? `${p.available} available, ${p.pending} pending` : "not read";
}

function stepRow(step: StepOutcome): string {
  const b = step.balanceChange;
  const platform = b ? `${pence(b.platformAvailable)} / ${pence(b.platformPending)}` : "not read";
  const connected = b
    ? `${pence(b.connectedAvailable)} / ${pence(b.connectedPending)}`
    : "not read";
  const error = step.error ? `${step.error.code ?? step.error.type}: ${step.error.message}` : "";
  const kind = step.control ? `${step.kind} (control)` : step.kind;
  return `| ${cell(step.id)} | ${kind} | ${step.ok ? "yes" : "no"} | ${cell(error)} | ${platform} | ${connected} |`;
}

/** Amounts are pence (GBP); the change columns read "available / pending". */
export function renderMarkdownSummary(summary: CheckSummary): string {
  const lines: string[] = [
    "### Stripe test-mode transfer check",
    "",
    `Mode: ${summary.mode}. Steps: ${summary.totals.steps}, accepted ${summary.totals.succeeded}, refused ${summary.totals.rejected}.`,
  ];
  if (summary.fatal) {
    const code = cell(summary.fatal.code ?? summary.fatal.type);
    lines.push("", `**Run failed:** ${code}: ${cell(summary.fatal.message)}`);
  }
  lines.push(
    "",
    "Starting balances (pence)",
    "",
    `- Platform: ${position(summary.startingBalances?.platform)}`,
    `- Connected account: ${position(summary.startingBalances?.connected)}`,
  );
  const scenarios = [...new Set(summary.steps.map((s) => s.scenario))];
  for (const scenario of scenarios) {
    lines.push(
      "",
      `#### ${scenario}`,
      "",
      "| Step | Kind | Accepted | Error | Platform change | Connected change |",
      "|---|---|---|---|---|---|",
      ...summary.steps.filter((s) => s.scenario === scenario).map(stepRow),
    );
  }
  const failed = summary.cleanup.filter((c) => !c.ok);
  lines.push(
    "",
    `Cleanup: ${summary.cleanup.length - failed.length} of ${summary.cleanup.length} steps done.`,
  );
  for (const c of failed) {
    const why = `${cell(c.error?.code ?? c.error?.type)}: ${cell(c.error?.message)}`;
    lines.push(`- Failed: ${cell(c.action)} (${why})`);
  }
  return `${lines.join("\n")}\n`;
}
