import assert from "node:assert/strict";
import { test } from "node:test";
import { findAltViolations, isInScope } from "./check-artwork-alt.mjs";

const lines = (hits) => hits.map((hit) => hit.line);

test("reads the artwork, lot, gallery, viewer and work-card files", () => {
  for (const path of [
    "apps/shop/src/components/artwork/artwork-gallery.client.tsx",
    "apps/web/src/components/lot-page/lot-media/single-view.tsx",
    "apps/web/src/components/gallery/parts/filmstrip.tsx",
    "apps/shop/src/components/artwork/artwork-image-viewer.client.tsx",
    "apps/shop/src/components/catalogue/shop-edition-card.tsx",
    "apps/art/src/components/catalogue/art-artwork-card.tsx",
    "apps/web/src/components/marketing/department/department-work-card.tsx",
    "packages/marketing-ui/src/hang/marketing-hang.tsx",
  ]) {
    assert.equal(isInScope(path), true, path);
  }
});

test("leaves other pictures alone: sales, artists, articles, staff evidence and tests", () => {
  for (const path of [
    "apps/web/src/components/sections/sales/card/sale-card-media.tsx",
    "apps/shop/src/components/gallery-team/shop-gallery-team-band.tsx",
    "apps/art/src/components/editorial/art-editorial-card.tsx",
    "apps/web/src/components/admin/compliance-sof-board/sof-evidence-reviewer.tsx",
    "apps/web/src/components/gallery/parts/filmstrip.test.tsx",
    "apps/web/src/lib/lot-page/lot-image-alts.ts",
  ]) {
    assert.equal(isInScope(path), false, path);
  }
});

test("accepts an artworkAlt call and a view model's alt", () => {
  const source = [
    "<MediaImage src={a} alt={artworkAlt({ title })} />",
    "<MediaImage src={a} alt={card.imageAlt} />",
    "<MediaImage src={a} alt={image.alt} />",
    "<MediaImage src={a} alt={coverImageAlt} />",
    "<MediaImage src={a} alt={image?.alt} />",
  ].join("\n");
  assert.deepEqual(findAltViolations(source), []);
});

test("fails ?? and || fallbacks, to an empty string or to the title", () => {
  const source = [
    'alt={image.alt ?? ""}',
    'alt={image.alt || ""}',
    "alt={current.alt ?? title}",
    'alt={work.imageAlt ?? ""}',
  ].join("\n");
  assert.deepEqual(lines(findAltViolations(source)), [1, 2, 3, 4]);
});

test("fails a bare title, a template string and a written-out sentence", () => {
  const source = [
    "<img alt={lot.title} />",
    "<img alt={`${lot.title} by ${artist}`} />",
    '<img alt="A bronze head" />',
  ].join("\n");
  assert.deepEqual(lines(findAltViolations(source)), [1, 2, 3]);
});

test("fails an empty alt with no reason", () => {
  assert.deepEqual(lines(findAltViolations('<MediaImage src={a} alt="" />')), [1]);
  assert.deepEqual(lines(findAltViolations("<MediaImage src={a} alt={''} />")), [1]);
});

test("accepts an empty alt whose reason is a JSX comment before the element", () => {
  const source = [
    "<div>",
    "  {/* alt: duplicate of card title */}",
    '  <MediaImage src={a} alt="" />',
    "</div>",
  ].join("\n");
  assert.deepEqual(findAltViolations(source), []);
});

test("accepts an empty alt whose reason sits between the attributes", () => {
  const source = [
    "<MediaImage",
    "  src={a}",
    "  // alt: thumbnail inside a button already named",
    '  alt=""',
    "/>",
  ].join("\n");
  assert.deepEqual(findAltViolations(source), []);
});

test("does not take a reason from an earlier element", () => {
  const source = [
    "{/* alt: duplicate of card title */}",
    '<MediaImage src={a} alt="" />',
    "<p>words</p>",
    "<span>more words</span>",
    '<MediaImage src={b} alt="" />',
  ].join("\n");
  assert.deepEqual(lines(findAltViolations(source)), [5]);
});

test("needs a reason with words, not an empty comment", () => {
  assert.deepEqual(lines(findAltViolations('{/* alt: */}\n<MediaImage alt="" />')), [2]);
});

test("ignores alt written inside a comment", () => {
  const source = [
    ' * Images inside the card are `alt=""` and a picture link beside it is removed.',
    '// <img alt="" />',
  ].join("\n");
  assert.deepEqual(findAltViolations(source), []);
});

test("reads an alt expression that spans lines and holds braces", () => {
  const source = [
    "<MediaImage",
    "  alt={artworkAlt({",
    "    title: lot.title,",
    "  })}",
    "/>",
  ].join("\n");
  assert.deepEqual(findAltViolations(source), []);
});

test("fails a fallback written beside the helper call", () => {
  const source = [
    'alt={artworkAlt({ title }) ?? ""}',
    "alt={artworkAlt({ title }) || title}",
    "alt={staffAlt ? staffAlt : title}",
    'alt={image ? artworkAlt({ title }) : ""}',
    "alt={artworkAlt({ title: item ? a : b })}",
    "alt={card?.imageAlt}",
  ].join("\n");
  assert.deepEqual(lines(findAltViolations(source)), [1, 2, 3, 4]);
});

test("reads files named .client.tsx and the page title and story renderer", () => {
  for (const path of [
    "apps/shop/src/components/catalogue/shop-edition-card.client.tsx",
    "packages/marketing-ui/src/marketing-page-title.tsx",
    "apps/art/src/components/editorial/editorial-block-renderer.tsx",
  ]) {
    assert.equal(isInScope(path), true, path);
  }
  assert.equal(isInScope("apps/web/src/components/gallery/engine/media-lightbox.tsx"), false);
});

test("reads alt keys of a picture object", () => {
  const source = [
    'const a = { src, alt: "" };',
    'const b = { src, alt: image.alt ?? "" };',
    "const c = { src, alt: title };",
    'const d = { src, alt: "" /* alt: mood picture behind the title */ };',
    "const e = { src, alt: image.alt };",
    'const f = { key, alt: entry.alt ?? "" };',
    "type G = { src: string; alt: string };",
  ].join("\n");
  assert.deepEqual(lines(findAltViolations(source)), [1, 2, 3]);
});
