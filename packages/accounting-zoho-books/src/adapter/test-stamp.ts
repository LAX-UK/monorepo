import type { ZohoOrgConfig } from "./org-config.js";
import { ZOHO_BOOKS_REJECTIONS } from "./rejections.js";

/** Put before every LAX reference, reference number and LAX-numbered invoice number on test. */
export const TEST_REFERENCE_PREFIX = "TEST-";
/** Put before a contact's name on test. */
export const TEST_NAME_PREFIX = "TEST ";

type Json = Readonly<Record<string, unknown>>;

/** Body fields that hold a LAX reference or number, and so take the reference prefix. */
const REFERENCE_FIELDS = ["reference_number", "invoice_number", "bill_number"] as const;

const isRecord = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * How what we write to a Books organisation is marked. `NO_STAMP` (live) changes nothing;
 * `TestDataStamp` (a test organisation) marks every value that names a document and attaches the
 * `Test data` reporting tag. One interface, so a writer or a lookup never asks which mode it is in.
 */
export interface DocumentStamp {
  /** A value Books stores to identify a document (reference field, number): as stored. */
  value(raw: string): string;
  /** A request body as it is sent. */
  body<T>(body: T): T;
  /** Whether a body about to be sent carries every mark this stamp puts on one. */
  isMarked(body: unknown): boolean;
}

export const NO_STAMP: DocumentStamp = {
  value: (raw) => raw,
  body: (body) => body,
  isMarked: () => true,
};

/** The reporting tag and option every test record carries, from the organisation's `testData` block. */
function tagsOf(testData: NonNullable<ZohoOrgConfig["testData"]>) {
  return [{ tag_id: testData.tagId, tag_option_id: testData.tagOptionId }];
}

export class TestDataStamp implements DocumentStamp {
  private readonly tags: readonly { readonly tag_id: string; readonly tag_option_id: string }[];

  constructor(
    private readonly testData: NonNullable<ZohoOrgConfig["testData"]>,
    /** The id of the organisation's LAX reference custom field (`laxReferenceField.fieldId`). */
    private readonly laxReferenceFieldId: string,
  ) {
    this.tags = tagsOf(testData);
  }

  value(raw: string): string {
    return `${TEST_REFERENCE_PREFIX}${raw}`;
  }

  body<T>(body: T): T {
    if (!isRecord(body)) return body;
    const out: Record<string, unknown> = { ...body, tags: this.tags };
    for (const field of REFERENCE_FIELDS) {
      const held = out[field];
      if (typeof held === "string") out[field] = this.value(held);
    }
    if (typeof out.contact_name === "string") {
      out.contact_name = `${TEST_NAME_PREFIX}${out.contact_name}`;
    }
    if (Array.isArray(out.custom_fields)) {
      out.custom_fields = out.custom_fields.map((field: unknown) =>
        this.isReferenceField(field) && typeof field.value === "string"
          ? { ...field, value: this.value(field.value) }
          : field,
      );
    }
    if (Array.isArray(out.line_items)) {
      out.line_items = out.line_items.map((line: unknown) =>
        isRecord(line) ? { ...line, tags: this.tags } : line,
      );
    }
    return out as T;
  }

  isMarked(body: unknown): boolean {
    if (!isRecord(body)) return false;
    if (!this.hasTag(body.tags)) return false;
    for (const field of REFERENCE_FIELDS) {
      const held = body[field];
      if (
        held !== undefined &&
        !(typeof held === "string" && held.startsWith(TEST_REFERENCE_PREFIX))
      ) {
        return false;
      }
    }
    const name = body.contact_name;
    if (name !== undefined && !(typeof name === "string" && name.startsWith(TEST_NAME_PREFIX))) {
      return false;
    }
    const fields = body.custom_fields;
    if (fields !== undefined) {
      const ok =
        Array.isArray(fields) &&
        fields.every(
          (f) =>
            !this.isReferenceField(f) ||
            (typeof f.value === "string" && f.value.startsWith(TEST_REFERENCE_PREFIX)),
        );
      if (!ok) return false;
    }
    const lines = body.line_items;
    if (lines !== undefined) {
      if (!Array.isArray(lines)) return false;
      if (!lines.every((line) => isRecord(line) && this.hasTag(line.tags))) return false;
    }
    return true;
  }

  /** Whether a custom field is the LAX reference field, the only one that is stamped. */
  private isReferenceField(field: unknown): field is Json {
    return isRecord(field) && field.customfield_id === this.laxReferenceFieldId;
  }

  private hasTag(tags: unknown): boolean {
    return (
      Array.isArray(tags) &&
      tags.some(
        (t) =>
          isRecord(t) &&
          t.tag_id === this.testData.tagId &&
          t.tag_option_id === this.testData.tagOptionId,
      )
    );
  }
}

export type StampChoice =
  | { readonly ok: true; readonly stamp: DocumentStamp }
  | { readonly ok: false; readonly reason: string };

/**
 * Which stamp a write mode puts on what it writes to an organisation: `test_org` marks everything
 * with that organisation's `testData` block and refuses an organisation without one
 * (`zoho_books_test_stamp_missing`); `live` and `dry_run` never mark. The one place the mode is
 * turned into a stamp.
 */
export class StampPolicy {
  private readonly stamps = new Map<string, DocumentStamp>();

  constructor(private readonly mode: "dry_run" | "test_org" | "live") {}

  for(org: Pick<ZohoOrgConfig, "organizationId" | "testData" | "laxReferenceField">): StampChoice {
    if (this.mode !== "test_org") return { ok: true, stamp: NO_STAMP };
    if (!org.testData) {
      return { ok: false, reason: ZOHO_BOOKS_REJECTIONS.testStampMissing };
    }
    let stamp = this.stamps.get(org.organizationId);
    if (!stamp) {
      stamp = new TestDataStamp(org.testData, org.laxReferenceField.fieldId);
      this.stamps.set(org.organizationId, stamp);
    }
    return { ok: true, stamp };
  }
}
