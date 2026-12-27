/**
 * The rule behind `pnpm lint:kit-motion`: the shared kits name every duration and easing as a
 * `--lax-motion-*` or `--lax-ease-*` token (docs/design/motion.md, MO1). It reports a literal one:
 * a Tailwind `duration-150` or `ease-out` class, a `cubic-bezier(...)`, a time such as `200ms` or
 * `.7s`, or an easing keyword inside a `transition` or `animation` declaration.
 *
 * Not literals: zero lengths (`0s`, `0ms`), the `0.01ms` of the reduced-motion override, and the
 * fallback inside a token reference such as `var(--lax-motion-enter, 200ms)`. A line that carries
 * the marker `motion-literal:` and a reason is allowed, for motion with no token (an ambient drift).
 */

const MARKER = "motion-literal:";

const CLASS_DURATION = /(?<![\w-])duration-(?:\d+|\[\d[^\]]*\])(?![\w-])/g;
const CLASS_EASE = /(?<![\w-])ease-(?:in|out|in-out|linear)(?![\w-])/g;
const BEZIER = /cubic-bezier\s*\(/g;
const DECLARATION =
  /(?:transition|animation)(?:-?(?:duration|delay|timing-function))?["']?\s*:[^;{}]*/gi;
const TIME = /(?<![\w.-])(\d*\.?\d+)(ms|s)(?![\w-])/g;
const KEYWORD = /(?<![\w-])ease(?:-in|-out|-in-out)?(?![\w-])/g;

/** Blanks block and line comments, keeping every offset, so the marker can still be read. */
function blankComments(text) {
  const blank = (m) => m.replace(/[^\n]/g, " ");
  return text
    .replace(/\/\*[\s\S]*?\*\//g, blank)
    .replace(/(^|[^:])(\/\/.*)$/gm, (_, a, b) => a + blank(b));
}

/** @returns {{ rule: string, text: string, line: number }[]} */
export function findKitMotionLiterals(source) {
  const code = blankComments(source);
  const rawLines = source.split("\n");
  const findings = [];
  const lineOf = (index) => code.slice(0, index).split("\n").length;
  const add = (rule, text, index) => {
    const line = lineOf(index);
    if (rawLines[line - 1]?.includes(MARKER)) return;
    findings.push({ rule, text: text.trim(), line });
  };

  for (const m of code.matchAll(CLASS_DURATION)) add("duration class", m[0], m.index);
  for (const m of code.matchAll(CLASS_EASE)) add("easing class", m[0], m.index);
  for (const m of code.matchAll(BEZIER)) add("cubic-bezier", m[0], m.index);
  for (const m of code.matchAll(DECLARATION)) {
    const body = m[0].replace(/var\([^)]*\)/g, "");
    for (const t of body.matchAll(TIME)) {
      const n = Number(t[1]);
      if (n === 0 || (t[2] === "ms" && n === 0.01)) continue;
      add("literal time", m[0].replace(/\s+/g, " "), m.index);
      break;
    }
    // `ease-out` in a declaration is already reported as an easing class.
    if (body.replace(CLASS_EASE, "").match(KEYWORD)) {
      add("easing keyword", m[0].replace(/\s+/g, " "), m.index);
    }
  }
  return findings;
}
