import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isNewCoverage,
  isPublicFile,
  olderElementsImported,
} from "./bid-public-kit-rule.mjs";

const oldButton = 'import { Button } from "@auction/ui/components/button";';

test("rejects the older Button from its own path and from the package root", () => {
  assert.deepEqual(
    olderElementsImported("components/marketing/a.tsx", oldButton),
    ["Button"],
  );
  assert.deepEqual(
    olderElementsImported(
      "components/sections/a.tsx",
      'import { Button, cn } from "@auction/ui";',
    ),
    ["Button"],
  );
});

test("rejects Badge, Alert, Tabs and Input", () => {
  const text = [
    'import { Badge } from "@auction/ui/components/badge";',
    'import { Alert, AlertTitle } from "@auction/ui/components/alert";',
    'import { Tabs, TabsList } from "@auction/ui/components/tabs";',
    'import { Input } from "@auction/ui/components/input";',
  ].join("\n");
  assert.deepEqual(olderElementsImported("app/(marketing)/page.tsx", text), [
    "Alert",
    "Badge",
    "Input",
    "Tabs",
  ]);
});

test("allows the kit, other shared helpers and the older Button outside the public site", () => {
  assert.deepEqual(
    olderElementsImported(
      "components/marketing/a.tsx",
      'import { Button } from "@auction/ui/lax";\nimport { cn, DisplayHeading } from "@auction/ui";',
    ),
    [],
  );
  assert.deepEqual(
    olderElementsImported("components/marketing/a.test.tsx", oldButton),
    [],
  );
});

test("rejects the older Button in client, task and shared files", () => {
  for (const rel of [
    "components/dashboard/a.tsx",
    "components/sections/checkout/a.tsx",
    "app/(task)/verify-email/page.tsx",
    "app/(client)/home/page.tsx",
    "components/auth/a.tsx",
    "components/forms/a.tsx",
    "lib/telephone/a.tsx",
  ]) {
    assert.deepEqual(olderElementsImported(rel, oldButton), ["Button"], rel);
  }
});

test("rejects every older element in client, task, component and lib files", () => {
  const badge = 'import { Badge } from "@auction/ui/components/badge";';
  for (const rel of [
    "components/dashboard/a.tsx",
    "app/(client)/home/page.tsx",
    "app/(task)/verify-email/page.tsx",
    "lib/telephone/a.tsx",
  ]) {
    assert.deepEqual(olderElementsImported(rel, badge), ["Badge"], rel);
  }
  assert.deepEqual(olderElementsImported("components/admin/a.tsx", badge), []);
  assert.deepEqual(olderElementsImported("lib/admin/a.tsx", badge), []);
  assert.deepEqual(
    olderElementsImported("components/dashboard/a.test.tsx", badge),
    [],
  );
});

test("rejects each newly covered module and names its element", () => {
  const modules = {
    dialog: ["Dialog", "Dialog"],
    sheet: ["Sheet", "Sheet"],
    "bottom-sheet": ["BottomSheet", "BottomSheet"],
    skeleton: ["Skeleton", "Skeleton"],
    "radio-group": ["RadioGroup", "RadioGroup"],
    "dot-status-pill": ["DotStatusPill", "DotStatusPill"],
    "live-badge": ["LiveBadge", "LiveBadge"],
    "lot-auction-type-pill": ["LotAuctionTypePill", "LotAuctionTypePill"],
    label: ["Label", "Label"],
    "password-input": ["PasswordInput", "PasswordInput"],
    checkbox: ["Checkbox", "Checkbox"],
    select: ["Select", "Select"],
    tooltip: ["Tooltip", "Tooltip"],
    "dropdown-menu": ["DropdownMenu", "DropdownMenu"],
  };
  for (const [mod, [name, element]] of Object.entries(modules)) {
    const text = `import { ${name} } from "@auction/ui/components/${mod}";`;
    assert.deepEqual(
      olderElementsImported("components/marketing/a.tsx", text),
      [element],
      mod,
    );
    assert.deepEqual(
      olderElementsImported("components/forms/a.tsx", text),
      [element],
      mod,
    );
    assert.deepEqual(
      olderElementsImported("components/admin/a.tsx", text),
      [],
      mod,
    );
  }
  assert.deepEqual(
    olderElementsImported(
      "components/forms/a.tsx",
      'import { Card } from "@auction/ui/components/card";',
    ),
    [],
  );
});

test("marks uses in the newly covered modules and folders", () => {
  assert.equal(isNewCoverage("components/marketing/a.tsx", "Dialog"), true);
  assert.equal(isNewCoverage("components/forms/a.tsx", "Badge"), true);
  assert.equal(isNewCoverage("app/(client)/a/page.tsx", "Alert"), true);
  assert.equal(isNewCoverage("components/marketing/a.tsx", "Badge"), false);
  assert.equal(
    isNewCoverage("components/layout/header-search.tsx", "Input"),
    false,
  );
});

test("never baselines the older Button, in any folder", () => {
  for (const rel of [
    "components/exports/a.tsx",
    "components/forms/a.tsx",
    "app/(client)/a/page.tsx",
    "components/marketing/a.tsx",
    "components/layout/header-search.tsx",
  ]) {
    assert.equal(isNewCoverage(rel, "Button"), false, rel);
  }
  // Baselined Badge and Alert uses outside the original folders still qualify.
  assert.equal(isNewCoverage("components/exports/a.tsx", "Badge"), true);
  assert.equal(isNewCoverage("components/exports/a.tsx", "Alert"), true);
});

test("the repro (LoadingButton and Button in an exports file) is still seen as Button", () => {
  const text = [
    'import { LoadingButton } from "@auction/ui/components/loading-button";',
    'import { Button } from "@auction/ui";',
    'import { Badge } from "@auction/ui/components/badge";',
  ].join("\n");
  assert.deepEqual(
    olderElementsImported("components/exports/export-confirm-sheet.tsx", text),
    ["Badge", "Button"],
  );
});

test("leaves the staff tools and tests alone", () => {
  assert.deepEqual(
    olderElementsImported("components/admin/a.tsx", oldButton),
    [],
  );
  assert.deepEqual(
    olderElementsImported("app/admin/a/page.tsx", oldButton),
    [],
  );
  assert.deepEqual(
    olderElementsImported("components/auth/a.test.tsx", oldButton),
    [],
  );
});

test("covers the header chrome files, the shared folders and not the staff folders", () => {
  assert.equal(isPublicFile("components/layout/header-search.tsx"), true);
  assert.equal(isPublicFile("components/layout/shell-user-menu.tsx"), true);
  assert.equal(isPublicFile("components/admin/a.tsx"), false);
  assert.equal(isPublicFile("lib/admin/a.tsx"), false);
  assert.equal(isPublicFile("app/admin/a/page.tsx"), false);
  assert.equal(isPublicFile("components/sections/checkout/a.tsx"), false);
});

test("rejects the loading wrapper around the older Button", () => {
  assert.deepEqual(
    olderElementsImported(
      "components/auth/a.tsx",
      'import { AsyncButton } from "@auction/ui/components/loading-button";',
    ),
    ["Button"],
  );
});
