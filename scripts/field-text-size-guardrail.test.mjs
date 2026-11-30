import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFieldTextSizeSource } from "./field-text-size-guardrail.mjs";

const FILE = "apps/web/src/components/example.tsx";

test("flags a bare text-sm on a Textarea, across lines", () => {
  const src = `<Textarea\n  rows={5}\n  className="font-body text-sm"\n  {...field}\n/>`;
  const out = checkFieldTextSizeSource(FILE, src);
  assert.equal(out.length, 1);
  assert.match(out[0], /example\.tsx:1: <Textarea> sets text-sm/);
});

test("flags text-xs and a pixel size under 16px on an Input", () => {
  assert.equal(checkFieldTextSizeSource(FILE, `<Input className="text-xs" />`).length, 1);
  assert.equal(
    checkFieldTextSizeSource(FILE, `<Input className={cn("h-9 text-[13px]")} />`).length,
    1,
  );
});

test("accepts the kit's step and breakpoint-prefixed sizes", () => {
  assert.deepEqual(checkFieldTextSizeSource(FILE, `<Input className="font-body" />`), []);
  assert.deepEqual(
    checkFieldTextSizeSource(FILE, `<input className="text-base md:text-sm" />`),
    [],
  );
  assert.deepEqual(checkFieldTextSizeSource(FILE, `<Textarea className="text-[16px]" />`), []);
});

test("ignores non-text inputs, other components and admin screens", () => {
  assert.deepEqual(
    checkFieldTextSizeSource(FILE, `<input type="checkbox" className="text-sm" />`),
    [],
  );
  assert.deepEqual(checkFieldTextSizeSource(FILE, `<InputGroup className="text-sm" />`), []);
  assert.deepEqual(checkFieldTextSizeSource(FILE, `<SelectTrigger className="text-sm" />`), []);
  assert.deepEqual(
    checkFieldTextSizeSource(
      "apps/web/src/components/admin/x.tsx",
      `<Input className="text-sm" />`,
    ),
    [],
  );
});

test("does not read past an arrow function's => inside the tag", () => {
  const src = `<Input onChange={(e) => set(e.target.value)} />\n<p className="text-sm">Hint</p>`;
  assert.deepEqual(checkFieldTextSizeSource(FILE, src), []);
});
