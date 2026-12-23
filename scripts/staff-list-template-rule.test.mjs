import assert from "node:assert/strict";
import { test } from "node:test";
import { importsKitListScreen } from "./staff-list-template-rule.mjs";

test("a value import of the kit's list screen counts", () => {
  assert.equal(
    importsKitListScreen('import { AccountingQueueList } from "@auction/staff-ui/finance";'),
    true,
  );
  assert.equal(
    importsKitListScreen(
      'import {\n  type AccountingActionInput,\n  AccountingQueueList as Queue,\n} from "@auction/staff-ui/finance";',
    ),
    true,
  );
});

test("copy, helpers and types from the same subpath do not count", () => {
  assert.equal(
    importsKitListScreen('import { ACCOUNTING_DESCRIPTION } from "@auction/staff-ui/finance";'),
    false,
  );
  assert.equal(
    importsKitListScreen(
      'import { ACCOUNTING_DESCRIPTION, type AccountingSearch } from "@auction/staff-ui/finance";',
    ),
    false,
  );
  assert.equal(
    importsKitListScreen('import { toAccountingStaffRows } from "@auction/staff-ui/finance";'),
    false,
  );
});

test("a type-only import of a list name or of its props does not count", () => {
  assert.equal(
    importsKitListScreen('import type { AccountingQueueList } from "@auction/staff-ui/finance";'),
    false,
  );
  assert.equal(
    importsKitListScreen(
      'import { type AccountingQueueList, type AccountingQueueListProps } from "@auction/staff-ui/finance";',
    ),
    false,
  );
});
