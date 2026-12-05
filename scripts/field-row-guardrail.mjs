/**
 * Fields placed side by side go in the kit's `FieldRow` (`@auction/ui/lax/field-row`, re-exported
 * by `@auction/staff-ui`). A Field stacks its label, hint, control and error, so in a plain
 * `grid-cols-*` wrapper a hint on one field drops its control below its neighbour's. `FieldRow`
 * puts every field's label, hint, control and error on shared grid rows.
 *
 * This flags an element whose `className` sets `grid-cols-*` and that directly contains two or
 * more `<Field>`s.
 */

/** Files that may keep an ad-hoc grid of Fields, with the reason. */
export const FIELD_ROW_ALLOWED = {
  "apps/web/src/components/admin/kit/sheet-fields.tsx":
    "the kit showcase lays every Field state out as specimens, not as a form",
  "apps/web/src/components/admin/kit/sheet-sourced-field.tsx":
    "the kit showcase lays Sourced fields out as specimens, not as a form",
  "apps/web/src/components/sections/press/press-filter-form.tsx":
    "a filter bar: three fields and the Apply button on one line, bottom-aligned (items-end), with a result count under the search",
};

/** Components that may sit directly in a `FieldRow` beside Fields, with the reason. */
export const FIELD_ROW_CHILD_ALLOWED = {
  BlockText: "a local component whose root is a Field",
  CustodyChoice: "a labelled radio group with no single control; takes the whole band, top-aligned",
  ChoiceFieldset:
    "a labelled group of choices with no single control; the row gives it the whole band, top-aligned",
};

/** Directories whose `src` is checked: every app and every package. */
export const FIELD_ROW_ROOTS = ["apps", "packages"];

const GRID_COLS = /(^|[\s"'`{(:])grid-cols-/;

/** The opening tag starting at `start`, up to its closing `>` outside any `{…}` expression. */
function openingTag(text, start) {
  let depth = 0;
  let quote = null;
  let from = start + 1 + /^[\w.]*/.exec(text.slice(start + 1))[0].length;
  // Type arguments after the name (`<StaffEnumField<Form, Kind> …>`) are skipped whole.
  if (text[from] === "<") {
    let angle = 0;
    for (; from < text.length; from++) {
      if (text[from] === "<") angle++;
      else if (text[from] === ">" && --angle === 0) {
        from++;
        break;
      }
    }
  }
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (ch === quote && text[i - 1] !== "\\") quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === ">" && depth === 0 && text[i - 1] !== "=") return text.slice(start, i + 1);
  }
  return text.slice(start);
}

/** Each JSX tag in `text`, in order, with its name and whether it opens, closes or is self-closed. */
function* tags(text, from) {
  for (let i = from; i < text.length; i++) {
    if (text[i] !== "<") continue;
    // `useState<Foo>(…)`, `Array<T>`: a `<` straight after an identifier is a generic, not a tag.
    if (/[\w)\]]/.test(text[i - 1] ?? "")) continue;
    const next = text[i + 1];
    if (next === "/" && /[A-Za-z]/.test(text[i + 2] ?? "")) {
      const end = text.indexOf(">", i);
      yield { kind: "close", name: text.slice(i + 2, end).trim(), start: i, end: end + 1 };
      i = end;
    } else if (/[A-Za-z]/.test(next ?? "")) {
      const tag = openingTag(text, i);
      const name = /^<([\w.]+)/.exec(tag)[1];
      const end = i + tag.length;
      yield { kind: tag.endsWith("/>") ? "self" : "open", name, tag, start: i, end };
      i = end - 1;
    }
  }
}

/** A kit Field or a wrapper of one (`StaffTextField`, `EditorialTextField`…). */
const isField = (name) => name.endsWith("Field");

/** The names of the elements that are direct children of the element whose opening tag ends at `from`. */
function directChildren(text, from, name) {
  let depth = 0;
  const children = [];
  for (const t of tags(text, from)) {
    if (t.kind === "close") {
      if (depth === 0 && t.name === name) return children;
      depth = Math.max(0, depth - 1);
    } else {
      if (depth === 0) children.push(t.name);
      if (t.kind === "open") depth++;
    }
  }
  return children;
}

/** One violation per ad-hoc grid of two or more Fields, and per non-Field child of a `FieldRow`. */
export function checkFieldRowSource(rel, text) {
  if (rel in FIELD_ROW_ALLOWED) return [];
  const violations = [];
  for (const t of tags(text, 0)) {
    if (t.kind !== "open") continue;
    const line = () => text.slice(0, t.start).split("\n").length;
    if (/^[a-z]/.test(t.name) && /className=/.test(t.tag) && GRID_COLS.test(t.tag)) {
      if (directChildren(text, t.end, t.name).filter(isField).length < 2) continue;
      violations.push(
        `${rel}:${line()}: fields in a grid-cols-* wrapper — use FieldRow (@auction/ui/lax/field-row) so labels and controls stay aligned`,
      );
    } else if (t.name === "FieldRow") {
      for (const child of directChildren(text, t.end, t.name)) {
        if (isField(child) || child in FIELD_ROW_CHILD_ALLOWED) continue;
        violations.push(
          `${rel}:${line()}: <${child}> directly in a FieldRow — only Fields sit on the row's label/control grid; allow-list it with a reason in field-row-guardrail.mjs if it must`,
        );
      }
    }
  }
  return violations;
}
