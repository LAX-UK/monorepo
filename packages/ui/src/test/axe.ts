/**
 * axe on the WCAG 2.0–2.2 A and AA tags, for component tests. jsdom does not lay out or paint, so
 * contrast is left to the browser checks. Returns "rule: help" for each violation in `root`.
 */
export async function axeViolations(root: Element): Promise<string[]> {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(root, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((v) => `${v.id}: ${v.help}`);
}
