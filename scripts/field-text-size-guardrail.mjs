/**
 * CSW-2: a text field in a client app keeps the kit's size step (16px on phones, 14px from md).
 * iOS zooms the page when a focused field's text is under 16px, so a local `text-sm`, `text-xs`
 * or `text-[<16px]` on a field without a breakpoint prefix pins it to the small size on phones.
 * Staff screens (Bid admin) are desktop tools and are left out.
 */

/** Apps whose fields are checked, by `apps/<name>/src`. */
export const FIELD_TEXT_SIZE_APPS = ["web", "art", "account"];

const FIELD_TAG = /<(Input|Textarea|TextInput|TextArea|input|textarea)(?=[\s/>])/g;
const SMALL_TEXT =
  /(^|[\s"'`{(])(text-(?:sm|xs)|text-\[(?:[0-9]|1[0-5])(?:\.\d+)?px\])(?=[\s"'`})]|$)/;
const ADMIN_PATH = /(^|\/)(admin|\(admin\))\//;
const NON_TEXT_INPUT = /\btype=["'](?:checkbox|radio|hidden|file|range|color)["']/;

/** The opening tag starting at `start`, up to its closing `>` outside any `{…}` expression. */
function openingTag(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === ">" && depth === 0 && text[i - 1] !== "=") return text.slice(start, i + 1);
  }
  return text.slice(start);
}

/** Returns one violation per field in `text` that sets a small text size without a breakpoint. */
export function checkFieldTextSizeSource(rel, text) {
  if (ADMIN_PATH.test(rel)) return [];
  const violations = [];
  for (const match of text.matchAll(FIELD_TAG)) {
    const tag = openingTag(text, match.index);
    if (NON_TEXT_INPUT.test(tag)) continue;
    const small = tag.match(SMALL_TEXT);
    if (!small) continue;
    const line = text.slice(0, match.index).split("\n").length;
    violations.push(
      `${rel}:${line}: <${match[1]}> sets ${small[2]} — fields keep the kit's 16px phone size (CSW-2); use md:${small[2]} if it must be smaller from md`,
    );
  }
  return violations;
}
