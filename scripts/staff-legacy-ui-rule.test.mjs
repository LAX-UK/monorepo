import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isRatchetedAdminFile,
  laxImportViolations,
  legacyUiViolation,
} from "./staff-legacy-ui-rule.mjs";

test("Bid admin: rejects @auction/ui/components in admin folders only", () => {
  const text = 'import { Button } from "@auction/ui/components/button";';
  assert.ok(legacyUiViolation("web", "components/admin/x.tsx", text));
  assert.ok(legacyUiViolation("web", "app/admin/page.tsx", text));
  assert.equal(legacyUiViolation("web", "components/public/x.tsx", text), null);
  assert.equal(
    legacyUiViolation("web", "components/admin/x.tsx", 'import { cn } from "@auction/ui";'),
    null,
  );
});

test("LAX Admin: rejects the package root and any subpath", () => {
  assert.ok(legacyUiViolation("shop-admin", "app/a.tsx", 'import { Button } from "@auction/ui";'));
  assert.ok(
    legacyUiViolation("shop-admin", "components/a.tsx", "import x from '@auction/ui/lib/utils';"),
  );
  assert.ok(
    legacyUiViolation(
      "shop-admin",
      "components/a.tsx",
      'import { Tooltip } from "@auction/ui/components/tooltip";',
    ),
  );
});

test("LAX Admin: allows the staff kit and tests", () => {
  assert.equal(
    legacyUiViolation(
      "shop-admin",
      "app/a.tsx",
      'import { StaffButton } from "@auction/staff-ui";',
    ),
    null,
  );
  assert.equal(
    legacyUiViolation("shop-admin", "components/a.test.tsx", 'vi.mock("@auction/ui/components/x")'),
    null,
  );
  assert.equal(
    legacyUiViolation("shop-admin", "test/radix-stubs.tsx", 'from "@auction/ui/components/button"'),
    null,
  );
});

const LAX = 'import { Notice } from "@auction/ui/lax";';
const OK = 'import { Notice } from "@auction/staff-ui";';

test("lax ratchet: covers Bid admin source, not tests or other folders", () => {
  assert.ok(isRatchetedAdminFile("components/admin/x.tsx"));
  assert.ok(isRatchetedAdminFile("app/admin/(platform)/page.tsx"));
  assert.equal(isRatchetedAdminFile("components/admin/x.test.tsx"), false);
  assert.equal(isRatchetedAdminFile("components/public/x.tsx"), false);
  assert.equal(isRatchetedAdminFile("components/admin/styles.css"), false);
});

test("lax ratchet: a new file importing @auction/ui/lax is refused", () => {
  const messages = laxImportViolations([{ rel: "components/admin/new.tsx", text: LAX }], []);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /components\/admin\/new\.tsx.*@auction\/staff-ui/);
});

test("lax ratchet: subpaths count, and listed files pass", () => {
  const sub = 'import { Count } from "@auction/ui/lax/count";';
  const files = [{ rel: "components/admin/old.tsx", text: sub }];
  assert.equal(laxImportViolations(files, ["components/admin/old.tsx"]).length, 0);
  assert.equal(laxImportViolations(files, []).length, 1);
});

test("lax ratchet: an entry whose file no longer imports it is stale", () => {
  const files = [{ rel: "components/admin/done.tsx", text: OK }];
  const messages = laxImportViolations(files, [
    "components/admin/done.tsx",
    "components/admin/gone.tsx",
  ]);
  assert.equal(messages.length, 2);
  assert.ok(messages.every((m) => /no longer imports/.test(m)));
});

test("lax ratchet: the staff kit and tests are never flagged", () => {
  const files = [
    { rel: "components/admin/a.tsx", text: OK },
    { rel: "components/admin/a.test.tsx", text: LAX },
    { rel: "components/public/b.tsx", text: LAX },
  ];
  assert.deepEqual(laxImportViolations(files, []), []);
});
