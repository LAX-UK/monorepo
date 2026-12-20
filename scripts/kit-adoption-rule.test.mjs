import assert from "node:assert/strict";
import { test } from "node:test";
import { findingsFor, isExempt, openingTags, stripComments } from "./kit-adoption-rule.mjs";

const f = (text, rel = "components/x.tsx", app = "web", read = () => null) =>
  findingsFor(rel, text, app, read);

test("buttonVariants(): the look of a CardLinkCue is not a finding, a link's is", () => {
  assert.deepEqual(
    f(
      `<CardLinkCue className={buttonVariants({ variant: "primary", size: "md" })}>Go</CardLinkCue>`,
    ),
    {},
  );
  assert.deepEqual(
    f(
      `<CardLinkCue className={cn(buttonVariants({ variant: "secondary" }), "hidden xl:inline-flex")}>Go</CardLinkCue>`,
    ),
    {},
  );
  assert.deepEqual(
    f(
      "<><CardLinkCue className={buttonVariants({})}>Go</CardLinkCue><Link className={buttonVariants({})} /></>",
    ),
    { buttonVariants: 1 },
  );
});

test("buttonVariants(): fails on a call, passes on Button", () => {
  assert.deepEqual(f(`<a className={buttonVariants({ variant: "primary" })} />`), {
    buttonVariants: 1,
  });
  assert.deepEqual(f(`<Button variant="primary">Go</Button>`), {});
  assert.deepEqual(f("const x = other.buttonVariants"), {});
});

test("hand-written button classes: fails on a, Link and button; passes on kit and on plain links", () => {
  const hand = "inline-flex h-10 items-center rounded-md bg-lax-accent px-4 text-lax-14";
  assert.deepEqual(f(`<a href="/x" className="${hand}">Go</a>`), {
    handButton: 1,
  });
  assert.deepEqual(f(`<Link href="/x" className={cn("${hand}", open && "ring-2")}>Go</Link>`), {
    handButton: 1,
  });
  assert.deepEqual(
    f(`<button onClick={() => go()} className="inline-flex rounded border px-3 py-2">x</button>`),
    {
      handButton: 1,
    },
  );
  assert.deepEqual(f(`<ButtonLink href="/x">Go</ButtonLink>`), {});
  assert.deepEqual(f(`<a href="/x" className="underline text-lax-fg">Go</a>`), {});
  assert.deepEqual(f(`<a href="/x" className="inline-flex items-center gap-1">Go</a>`), {});
});

test("hand-rolled pill: fails on a small rounded-full bg chip; passes on a round avatar and StatusBadge", () => {
  assert.deepEqual(
    f(`<span className="rounded-full bg-lax-sunken px-2 py-0.5 text-lax-12">Live</span>`),
    { handPill: 1 },
  );
  assert.deepEqual(f(`<li className="rounded-full bg-lax-sunken px-2 py-1 text-xs">x</li>`), {
    handPill: 1,
  });
  assert.deepEqual(f(`<StatusBadge status="live" />`), {});
  assert.deepEqual(f(`<span className="rounded-full bg-lax-sunken size-8" />`), {});
  assert.deepEqual(f(`<span className="rounded-md bg-lax-sunken px-2 py-0.5 text-xs" />`), {});
});

test("older badge imports: fails on the badge family; passes on the lax StatusBadge", () => {
  const out = f(
    `import { Badge } from "@auction/ui/components/badge";\nimport { LiveBadge } from "@auction/ui/components/live-badge";`,
  );
  assert.equal(out.olderBadgeImport, 2);
  assert.equal(out.olderImport, 2);
  assert.deepEqual(f(`import { StatusBadge } from "@auction/ui/lax/status-badge";`), {});
});

test("text-[NNpx]: fails on arbitrary pixel sizes, with variants; passes on lax steps", () => {
  assert.deepEqual(f(`<p className="text-[10px] md:text-[13px]" />`), {
    pxText: 2,
  });
  assert.deepEqual(f(`<p className="text-lax-13 text-[var(--x)] w-[10px]" />`), {});
});

test("rounded-[Npx]: fails on arbitrary radii, also per corner; passes on lax steps", () => {
  assert.deepEqual(f(`<p className="rounded-[6px] md:rounded-tl-[4px]" />`), {
    pxRadius: 2,
  });
  assert.deepEqual(f(`<p className="rounded-lax-card rounded-full rounded-md" />`), {});
});

test("Tailwind palette colours: fails on slate-500, hover:red-600; passes on lax tokens and non-colour utilities", () => {
  assert.deepEqual(f(`<p className="text-slate-500 hover:bg-red-600/10" />`), {
    paletteColour: 2,
  });
  assert.deepEqual(f(`<p className="text-lax-muted bg-lax-danger-bg grid-cols-12 p-100" />`), {});
});

test("brand-NNN colour scale: fails on brand-600; passes on brand tokens without a scale", () => {
  assert.deepEqual(f(`<p className="text-brand-600 bg-brand-50" />`), {
    brandScale: 2,
  });
  assert.deepEqual(f(`<p className="text-lax-accent" />`), {});
});

test("white/black utilities: fails on bg-white and text-black; passes on lax tokens and words", () => {
  assert.deepEqual(f(`<p className="bg-white text-black/80 dark:border-white" />`), {
    whiteBlack: 3,
  });
  assert.deepEqual(f(`<p className="bg-lax-surface">white text-whitespace</p>`), {});
});

test("raw colours: fails on hex, rgb and hsl; passes on anchors, urls and var()", () => {
  assert.deepEqual(
    f(
      `const a = "#1a2b3c"; const b = "#fff"; const c = "rgb(0 0 0)"; const d = "hsl(10 20% 30%)";`,
    ),
    {
      rawColour: 4,
    },
  );
  assert.deepEqual(
    f(`<a href="#add">x</a> <a href="/p#abcdef">y</a> color: "var(--lax-fg)" hsl(var(--x))`),
    {},
  );
});

test("local formatting: fails on each form; passes on kit formatters", () => {
  assert.deepEqual(
    f(
      `new Intl.NumberFormat("en-GB"); n.toLocaleString(); n.toFixed(2); "£" + n; \`£\${n}\`; { style: "currency" }`,
    ),
    { localFormat: 6 },
  );
  assert.deepEqual(f("formatMoney(n); formatCount(n); n.toFixed(1); d.toLocaleDateString()"), {});
});

test("spinners and Loading text: fails on each form; passes on Skeleton", () => {
  assert.deepEqual(f(`<Loader2 className="animate-spin" /> <Spinner /> <p>Loading…</p>`), {
    spinner: 4,
  });
  assert.deepEqual(f(`<Skeleton className="h-4" /> <p>Loaded</p>`), {});
});

test("loading routes: fails without PageSkeleton, passes with it directly or through local imports", () => {
  assert.deepEqual(
    f(
      `export default function L() { return <div className="animate-pulse" /> }`,
      "app/x/loading.tsx",
    ),
    {
      loadingRoute: 1,
    },
  );
  assert.deepEqual(
    f(
      `import { PageSkeleton } from "@auction/ui/lax/page-skeleton"; export default () => <PageSkeleton />`,
      "app/x/loading.tsx",
    ),
    {},
  );
  const files = {
    "components/a.tsx": `import { B } from "./b"; export const A = B;`,
    "components/b.tsx": `import { PageSkeleton } from "@auction/ui/lax/page-skeleton"; export const B = PageSkeleton;`,
  };
  const read = (rel) => files[rel] ?? null;
  assert.deepEqual(
    f(`import { A } from "@/components/a"; export default A;`, "app/x/loading.tsx", "web", read),
    {},
  );
  assert.deepEqual(
    f(`import { A } from "@/components/zzz"; export default A;`, "app/x/loading.tsx", "web", read),
    {
      loadingRoute: 1,
    },
  );
  assert.deepEqual(f("export default () => null", "app/x/page.tsx"), {});
});

test("loading routes: staff skeletons count in admin folders only", () => {
  const staff = `import { ListPageSkeleton } from "@auction/staff-ui"; export default () => <ListPageSkeleton />`;
  assert.deepEqual(f(staff, "app/admin/x/loading.tsx"), {});
  assert.deepEqual(f(staff, "app/x/loading.tsx"), { loadingRoute: 1 });
  assert.deepEqual(f(staff, "app/x/loading.tsx", "shop-admin"), {});
});

test("loading routes: SectionsPageSkeleton counts as a staff skeleton in admin folders only", () => {
  const sections = `import { SectionsPageSkeleton } from "@auction/staff-ui"; export default () => <SectionsPageSkeleton title="X" sections={[]} />`;
  assert.deepEqual(f(sections, "app/admin/x/loading.tsx"), {});
  assert.deepEqual(f(sections, "app/x/loading.tsx"), { loadingRoute: 1 });
  assert.deepEqual(f(sections, "app/x/loading.tsx", "shop-admin"), {});
});

test("loading routes: follows imports at most four levels deep", () => {
  const files = {
    "a1.tsx": `import "./a2";`,
    "a2.tsx": `import "./a3";`,
    "a3.tsx": `import "./a4";`,
    "a4.tsx": `import "./a5";`,
    "a5.tsx": "export const S = PageSkeleton;",
    "b4.tsx": "export const S = PageSkeleton;",
  };
  const read = (rel) => files[rel] ?? null;
  assert.deepEqual(f(`import "@/a1";`, "app/loading.tsx", "web", read), {
    loadingRoute: 1,
  });
  assert.deepEqual(
    f(`import "@/a1";`, "app/loading.tsx", "web", (r) =>
      r === "a4.tsx" ? "export const S = PageSkeleton;" : read(r),
    ),
    {},
  );
});

test("older @auction/ui/components imports: fails on a module with a replacement; passes on one without", () => {
  assert.deepEqual(f(`import { Dialog } from "@auction/ui/components/dialog";`), {
    olderImport: 1,
  });
  assert.deepEqual(f(`import { Sheet } from "@auction/ui/components/sheet";`), {
    olderImport: 1,
  });
  assert.deepEqual(f(`import { Card } from "@auction/ui/components/card";`), {});
  assert.deepEqual(f(`import { Dialog } from "@auction/ui/lax";`), {});
});

test('role="alert"/"status": fails without Notice; passes in a file that uses Notice', () => {
  assert.deepEqual(f(`<div role="alert">Oops</div><p role='status'>ok</p>`), {
    roleAlert: 2,
  });
  assert.deepEqual(
    f(`import { Notice } from "@auction/ui/lax"; <Notice /><div role="status" />`),
    {},
  );
});

test("forms: fails on 2+ fields with no summary; passes with a summary, one field, or no form", () => {
  const form = `<form><input name="a" /><input name="b" /></form>`;
  assert.deepEqual(f(form), { formNoSummary: 1 });
  assert.deepEqual(f(`${form} useFormErrors()`), {});
  assert.deepEqual(f("<form><ErrorSummary /><Field /><Field /></form>"), {});
  // The marketing wrapper is the kit's ErrorSummary under its consumer-page name.
  assert.deepEqual(f("<form><MarketingFormErrorSummary /><input /><input /></form>"), {});
  assert.deepEqual(f(`<form><input name="a" /></form>`), {});
  assert.deepEqual(f(`<div><input name="a" /><input name="b" /></div>`), {});
});

test("comments are ignored, URLs are not mistaken for comments", () => {
  assert.equal(stripComments("a // text-slate-500\nb /* bg-white */ c").includes("slate"), false);
  assert.deepEqual(f("// bg-white\n/* text-[10px] */\nconst x = 1;"), {});
  assert.deepEqual(f(`const u = "https://x.test"; const c = "bg-white";`), {
    whiteBlack: 1,
  });
});

test("exemptions: tests, fixtures, Open Graph images, declaration files and the listed files", () => {
  const bad = `<p className="bg-white text-[10px]" />`;
  assert.deepEqual(f(bad, "components/x.test.tsx"), {});
  assert.deepEqual(f(bad, "components/x.fixtures.ts"), {});
  assert.deepEqual(f(bad, "components/sale-cover.fixture.ts"), {});
  assert.deepEqual(f(bad, "test/setup.tsx"), {});
  assert.deepEqual(f(bad, "components/__tests__/x.tsx"), {});
  assert.deepEqual(f(bad, "app/lots/opengraph-image.tsx"), {});
  assert.deepEqual(f(bad, "lib/brand/og-colors.ts"), {});
  assert.deepEqual(f(bad, "lib/theme/audit-dark-mode.ts"), {});
  assert.equal(isExempt("apps/web/src/types/x.d.ts"), true);
  assert.equal(isExempt("apps/web/src/components/x.tsx"), false);
  assert.deepEqual(f(bad, "lib/brand/og-colors.ts", "art"), {
    whiteBlack: 1,
    pxText: 1,
  });
});

test("openingTags: reads past => and > inside expressions", () => {
  const tags = openingTags(`<a onClick={() => go(a > b)} className="x">t</a>`, ["a"]);
  assert.equal(tags.length, 1);
  assert.ok(tags[0].tag.endsWith(`className="x">`));
});

test("counts the loading-button module and the older Button from the package root", () => {
  const f = (text) => findingsFor("components/x.tsx", text, "web");
  assert.deepEqual(f(`import { LoadingButton } from "@auction/ui/components/loading-button";`), {
    olderImport: 1,
  });
  assert.deepEqual(f(`import { Button, cn } from "@auction/ui";`), {
    olderImport: 1,
  });
  assert.deepEqual(f(`import { cn, DisplayHeading } from "@auction/ui";`), {});
  assert.deepEqual(f(`import { Button } from "@auction/ui/lax";`), {});
});

test("forms: a hidden input is not a field", () => {
  // true finding still fires: two visible fields
  assert.deepEqual(f(`<form><input name="a" /><input name="b" /></form>`), { formNoSummary: 1 });
  // false positive: one visible control plus hidden inputs
  assert.deepEqual(
    f(
      `<form><input type="hidden" name="n" /><input type='hidden' name="s" /><Checkbox name="c" /></form>`,
    ),
    {},
  );
  // a hidden input does not hide a second visible field
  assert.deepEqual(
    f(`<form><input type="hidden" name="n" /><input name="a" /><input name="b" /></form>`),
    { formNoSummary: 1 },
  );
});

test("forms: a Field and the control inside it count once", () => {
  assert.deepEqual(f(`<form><Field label="A"><TextInput name="a" /></Field></form>`), {});
  // two Field-wrapped controls are still two fields
  assert.deepEqual(
    f(
      `<form><Field label="A"><TextInput name="a" /></Field><Field label="B"><TextInput name="b" /></Field></form>`,
    ),
    { formNoSummary: 1 },
  );
  // a Field wrapping nothing countable still counts as a field
  assert.deepEqual(f(`<form><Field label="A"><span /></Field><TextInput name="b" /></form>`), {
    formNoSummary: 1,
  });
});

test("forms: fields outside the form do not count towards it", () => {
  assert.deepEqual(
    f(
      `<Field label="A"><TextInput name="a" /></Field><form><Field label="B"><span /></Field></form>`,
    ),
    {},
  );
  // each form is counted on its own, and the fullest one decides
  assert.deepEqual(
    f(`<form><input name="a" /></form><form><input name="b" /><input name="c" /></form>`),
    { formNoSummary: 1 },
  );
  assert.deepEqual(f(`<form><input name="a" /></form><form><input name="b" /></form>`), {});
  // a one-field form beside a formless dialog with two fields still gets its finding
  assert.deepEqual(
    f(`<form><input name="a" /></form><Dialog><input name="b" /><input name="c" /></Dialog>`),
    { formNoSummary: 1 },
  );
  assert.deepEqual(f(`<form><input name="a" /></form><Dialog><input name="b" /></Dialog>`), {});
});

test("spinners: Loading… as a skeleton label is not a spinner; elsewhere it is", () => {
  assert.deepEqual(f(`<Skeleton label="Loading…" className="h-4" />`), {});
  assert.deepEqual(f(`<PageSkeleton label={"Loading..."} />`), {});
  assert.deepEqual(f("<p>Loading…</p>"), { spinner: 1 });
  assert.deepEqual(f(`<Skeleton label="Loading…" /><p>Loading…</p>`), { spinner: 1 });
  // the label written as screen-reader text right after a skeleton is the same thing
  assert.deepEqual(f(`<Skeleton className="h-3" /><span className="sr-only">Loading…</span>`), {});
  assert.deepEqual(f(`<p /><span className="sr-only">Loading…</span>`), { spinner: 1 });
  assert.deepEqual(f(`<Skeleton className="h-3" /><span>Loading…</span>`), { spinner: 1 });
  assert.deepEqual(f(`<Loader2 className="animate-spin" />`), { spinner: 2 });
});

test('role="status": an sr-only live region is not a message box; a visible one is', () => {
  assert.deepEqual(f(`<div role="status" className="sr-only">Saved</div>`), {});
  assert.deepEqual(f(`<p aria-live="polite" role="alert" className="sr-only">x</p>`), {});
  assert.deepEqual(f(`<div role="status" className="text-lax-fg">Saved</div>`), { roleAlert: 1 });
  assert.deepEqual(f(`<div role="status" className="sr-only" /><p role="alert">Oops</p>`), {
    roleAlert: 1,
  });
});

test("sr-only live region: only an unconditional sr-only skips; variants and conditionals fire", () => {
  assert.deepEqual(f(`<div role="status" className="sm:sr-only">x</div>`), { roleAlert: 1 });
  assert.deepEqual(f(`<div role="status" className="md:sr-only">x</div>`), { roleAlert: 1 });
  assert.deepEqual(f(`<div role="status" className={cn(busy && "sr-only")}>x</div>`), {
    roleAlert: 1,
  });
  assert.deepEqual(f(`<div role="status" className={busy ? "sr-only" : "p-2"}>x</div>`), {
    roleAlert: 1,
  });
  assert.deepEqual(f(`<div role="status" className="p-1 sr-only">x</div>`), {});
});

test("rule-scoped exemption: sheet-artist-menu skips rawColour only", () => {
  const rel = "components/admin/kit/sheet-artist-menu.tsx";
  assert.deepEqual(f(`export const c = "#cbbba4";`, rel), {});
  assert.deepEqual(f("<p>Loading…</p>", rel), { spinner: 1 });
  assert.deepEqual(f(`<p>Loading…</p><i style={{ color: "#cbbba4" }} />`, rel), { spinner: 1 });
  assert.equal(isExempt(`apps/web/src/${rel}`), false);
});

test("data exemptions: exactly two whole-file exemptions, each only for its own path", () => {
  const colour = `export const c = "#cbbba4";`;
  for (const [app, rel] of [
    ["art", "app/dev/artwork-viewer/image/picture-svg.ts"],
    ["shop-admin", "server/domain/framing-catalogue.vm.ts"],
  ]) {
    assert.deepEqual(f(colour, rel, app), {}, rel);
    assert.equal(isExempt(`apps/${app}/src/${rel}`), true);
  }
  // neighbours of the exempt files are still checked
  assert.deepEqual(f(colour, "components/admin/kit/other.tsx"), { rawColour: 1 });
  assert.deepEqual(f(colour, "app/dev/artwork-viewer/image/other.ts", "art"), { rawColour: 1 });
  assert.deepEqual(f(colour, "server/domain/framing-catalogue.ts", "shop-admin"), {
    rawColour: 1,
  });
});
