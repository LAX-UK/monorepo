import assert from "node:assert/strict";
import { test } from "node:test";
import { scan } from "./check-kit-motion-literals.mjs";
import { findKitMotionLiterals } from "./kit-motion-rule.mjs";

const rules = (source) => findKitMotionLiterals(source).map((f) => f.rule);

test("flags literal duration and easing classes", () => {
  assert.deepEqual(rules('<i className="transition-colors duration-150 ease-out" />'), [
    "duration class",
    "easing class",
  ]);
  assert.deepEqual(rules('"duration-[300ms] ease-in-out"'), ["duration class", "easing class"]);
});

test("flags cubic-bezier, literal times and easing keywords in a declaration", () => {
  assert.deepEqual(rules(".a { animation: x .7s cubic-bezier(.2,.6,.2,1) both; }"), [
    "cubic-bezier",
    "literal time",
  ]);
  assert.deepEqual(rules(".a { transition: opacity 200ms var(--lax-ease-out); }"), [
    "literal time",
  ]);
  assert.deepEqual(rules(".a { animation: x var(--lax-motion-highlight) ease-out; }"), [
    "easing class",
  ]);
  assert.deepEqual(rules(".a { transition: opacity var(--lax-motion-hover) ease; }"), [
    "easing keyword",
  ]);
  assert.deepEqual(rules('style={{ transitionDuration: "0.3s" }}'), ["literal time"]);
  assert.deepEqual(rules(".a { animation-delay: 380ms; }"), ["literal time"]);
});

test("allows tokens, zero lengths, the reduced-motion 0.01ms and a token's fallback", () => {
  assert.deepEqual(
    rules(`
      .a { transition: opacity var(--lax-motion-enter, 200ms) var(--lax-ease-out); }
      .b { animation-delay: var(--reveal-delay, 0ms); transition-duration: 0s; }
      .c { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
      <i className="duration-lax-enter ease-lax-emphasize transition-colors" />
    `),
    [],
  );
});

test("ignores comments, and a line marked motion-literal", () => {
  assert.deepEqual(rules("/* it was a literal 300ms ease-out */\n// duration-150"), []);
  assert.deepEqual(
    rules(
      ".a { animation: x 14s cubic-bezier(0.2, 0.6, 0.3, 1) forwards; /* motion-literal: ambient drift */ }",
    ),
    [],
  );
});

test("the kits have no literal durations or easings", () => {
  assert.deepEqual(scan(), []);
});
