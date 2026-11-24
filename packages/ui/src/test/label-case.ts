/**
 * Labels are sentence case (TCM-14, CSW-108): no `uppercase` and no caps-style letter spacing
 * (`tracking-wide`/`wider`/`widest`, the `--text-label-caps-tracking` tokens or a positive em
 * literal). Returns a short description of each element in `root` that still sets one.
 */
const CAPS_STYLE =
  /(?:^|\s)(?:[a-z-]+:)*(uppercase|tracking-(?:wide|wider|widest)|tracking-\[(?:var\(--text-label-caps[^\]]*|0?\.\d+em)\])(?=\s|$)/;

export function elementsWithCapsStyle(root: Element): string[] {
  const found: string[] = [];
  for (const el of [root, ...root.querySelectorAll("[class]")]) {
    const className = el.getAttribute("class") ?? "";
    const match = CAPS_STYLE.exec(className);
    if (match) found.push(`<${el.tagName.toLowerCase()}> ${match[1]}: "${el.textContent?.trim()}"`);
  }
  return found;
}
