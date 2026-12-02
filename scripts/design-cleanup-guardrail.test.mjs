import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkLegacyStatusBadgeSource,
  checkWorkspaceTokensSource,
  warnArbitraryScaleSource,
} from "./design-cleanup-guardrail.mjs";

test("flags marketing token classes under the workspace folders", () => {
  const src = `<p className="text-on-surface-variant hover:bg-surface-container-low/50 border-border-hairline">`;
  const out = checkWorkspaceTokensSource("components/dashboard/x.tsx", src);
  assert.equal(out.length, 3);
  assert.equal(checkWorkspaceTokensSource("app/(client)/bids/page.tsx", "bg-primary/10").length, 1);
});

test("accepts lax names and files outside the workspace", () => {
  const ok = `<p className="text-lax-fg bg-lax-sunken border-lax-line" />`;
  assert.deepEqual(checkWorkspaceTokensSource("components/workspace/x.tsx", ok), []);
  assert.deepEqual(checkWorkspaceTokensSource("components/marketing/x.tsx", "text-on-surface"), []);
});

test("flags the older StatusBadge path outside admin only", () => {
  const src = `import { StatusBadge } from "@auction/ui/components/status-badge";`;
  assert.equal(checkLegacyStatusBadgeSource("components/marketing/a.tsx", src).length, 1);
  assert.deepEqual(checkLegacyStatusBadgeSource("components/admin/a.tsx", src), []);
  assert.deepEqual(
    checkLegacyStatusBadgeSource(
      "components/marketing/a.tsx",
      `import { StatusBadge } from "@auction/ui/lax/status-badge";`,
    ),
    [],
  );
});

test("warns on arbitrary text sizes and radii", () => {
  const out = warnArbitraryScaleSource(
    "components/x.tsx",
    `<p className="text-[13px] md:text-[11px] rounded-[6px] rounded-tl-[4px] text-lax-13">`,
  );
  assert.equal(out.length, 4);
  assert.deepEqual(warnArbitraryScaleSource("components/admin/x.tsx", "text-[13px]"), []);
});
