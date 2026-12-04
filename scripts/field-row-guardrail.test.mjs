import assert from "node:assert/strict";
import { test } from "node:test";
import { FIELD_ROW_ALLOWED, checkFieldRowSource } from "./field-row-guardrail.mjs";

const FILE = "apps/web/src/components/example.tsx";

test("flags a grid-cols wrapper with two Fields, across lines", () => {
  const src = `<div className="grid gap-4 sm:grid-cols-2">
  <Field label="Type">
    <Select />
  </Field>
  <Field label="Label" description="Shown instead of the file name.">
    <TextInput />
  </Field>
</div>`;
  const out = checkFieldRowSource(FILE, src);
  assert.equal(out.length, 1);
  assert.match(out[0], /example\.tsx:1: fields in a grid-cols-\* wrapper — use FieldRow/);
});

test("flags Fields inside conditionals and arrow-function attributes", () => {
  const src = `<div className={cn("grid grid-cols-3", x)} onClick={() => go()}>
  {a ? <Field label="A"><X /></Field> : null}
  <Field label="B"><X /></Field>
</div>`;
  assert.equal(checkFieldRowSource(FILE, src).length, 1);
});

test("accepts FieldRow and a grid with a single Field", () => {
  assert.deepEqual(
    checkFieldRowSource(FILE, `<FieldRow><Field label="A" /><Field label="B" /></FieldRow>`),
    [],
  );
  assert.deepEqual(
    checkFieldRowSource(
      FILE,
      `<div className="grid grid-cols-2"><Field label="A"><X /></Field><Button /></div>`,
    ),
    [],
  );
});

test("does not count Fields nested deeper than the grid's own children", () => {
  const src = `<div className="grid sm:grid-cols-2">
  <section><Field label="A"><X /></Field><Field label="B"><X /></Field></section>
  <Aside />
</div>`;
  assert.deepEqual(checkFieldRowSource(FILE, src), []);
});

test("ignores a grid that is not a column grid", () => {
  const src = `<div className="grid gap-3"><Field label="A"><X /></Field><Field label="B"><X /></Field></div>`;
  assert.deepEqual(checkFieldRowSource(FILE, src), []);
});

test("every allowed file states why", () => {
  for (const [file, reason] of Object.entries(FIELD_ROW_ALLOWED)) {
    assert.ok(file.endsWith(".tsx"));
    assert.ok(reason.length > 20);
  }
});

test("counts Field wrappers and reads type arguments as part of the tag", () => {
  const src = `<div className="grid sm:grid-cols-2">
  <StaffMoneyField<Form, "a"> name="a" label="A" />
  <StaffTextField name="b" label="B" />
</div>`;
  assert.equal(checkFieldRowSource(FILE, src).length, 1);
  assert.deepEqual(
    checkFieldRowSource(
      FILE,
      `const [a, setA] = useState<Array<string>>([]);\n<div className="grid grid-cols-2"><X /></div>`,
    ),
    [],
  );
});

test("flags a non-Field child directly in a FieldRow unless allow-listed", () => {
  const out = checkFieldRowSource(
    FILE,
    `<FieldRow><Field label="A"><X /></Field><Aside /></FieldRow>`,
  );
  assert.equal(out.length, 1);
  assert.match(out[0], /<Aside> directly in a FieldRow/);
  assert.deepEqual(
    checkFieldRowSource(
      FILE,
      `<FieldRow><Field label="A"><X /></Field><ChoiceFieldset legend="L" /></FieldRow>`,
    ),
    [],
  );
});
