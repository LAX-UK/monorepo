import {
  type AccountingDocument,
  DEFAULT_PDF_FETCH_ALLOWANCE,
  type DocumentPdfPort,
  type IssuedDocument,
  type PdfOutcome,
  type StatusCheckAllowance,
} from "@auction/accounting-domain";
import { CallBudgetShare } from "../call-budget.js";
import type { CallBudget } from "../ports.js";
import { type ZohoApi, orgFor } from "./api.js";
import { KIND_SPECS } from "./kinds.js";
import type { ZohoOrgConfigs } from "./org-config.js";
import { ZOHO_BOOKS_REJECTIONS } from "./rejections.js";

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

const unavailable = (reason: string): PdfOutcome => ({ status: "unavailable", reason });
/** A failure that says nothing about the document itself: not counted against it. */
const transient = (reason: string): PdfOutcome => ({
  status: "unavailable",
  reason,
  transient: true,
});

/**
 * Only these say the document has no PDF to be had (Books has no such document, or refuses its
 * id); every other failure may pass by itself. Of the validation errors only Books' own 400/422
 * about the request, and a path built from a bad provider id, belong to the document. A bad
 * organisation id, any other 4xx (402, 405, 413...) and a 200 with a non-zero Zoho code (which Zoho
 * also uses for an invalid or unauthorised organisation) are organisation or configuration faults
 * that fail every document, so they stay transient and the tick ends.
 */
function isDocumentFault(error: {
  readonly kind: string;
  readonly code: string;
  readonly httpStatus?: number | undefined;
}): boolean {
  return (
    error.kind === "not_found" ||
    (error.kind === "validation" &&
      (error.code === "bad_path" ||
        ((error.httpStatus === 400 || error.httpStatus === 422) &&
          error.code !== "bad_organization_id"))) ||
    (error.kind === "unknown" &&
      (error.code === "empty_pdf" || error.code === "unexpected_content_type"))
  );
}

/**
 * The Books PDF of an issued invoice or credit note (`GET <kind path>/<id>?accept=pdf`), so LAX
 * keeps its own copy. Only a read: it works in every write mode and sends nothing to Books but the
 * request for the page. The document is asked for in its own organisation, by the identity Books
 * gave it. Anything that does not come back as a PDF is `unavailable` (nothing is stored; the copy
 * is fetched again on a later tick), with a reason that never carries Books' text.
 */
export class ZohoDocumentPdfGateway implements DocumentPdfPort {
  private share: CallBudgetShare | null = null;
  private shareDay = "";

  /**
   * `budget` is the daily budget `api` counts every call against. PDFs are fetched within a share
   * of it, built afresh each UTC day: a PDF that never arrives, tried on every tick, can spend no
   * more than the share, and never the part kept free for sending.
   */
  constructor(
    private readonly api: ZohoApi,
    private readonly orgs: ZohoOrgConfigs,
    private readonly budget: CallBudget,
    private readonly options: {
      readonly allowance?: StatusCheckAllowance;
      readonly now?: () => number;
    } = {},
  ) {}

  private currentShare(): CallBudgetShare {
    const day = new Date((this.options.now ?? Date.now)()).toISOString().slice(0, 10);
    if (!this.share || day !== this.shareDay) {
      this.share = new CallBudgetShare(
        this.budget,
        this.options.allowance ?? DEFAULT_PDF_FETCH_ALLOWANCE,
      );
      this.shareDay = day;
    }
    return this.share;
  }

  async fetchPdf(document: AccountingDocument, issued: IssuedDocument): Promise<PdfOutcome> {
    const spec = KIND_SPECS[document.kind];
    if (!spec.hasPdf) return unavailable(ZOHO_BOOKS_REJECTIONS.pdfNotAvailable);
    const choice = orgFor(this.orgs, document);
    if (!choice.ok) {
      // A document stored under another company than its product's fails the same way for ever:
      // it is the document's fault and is counted. A missing organisation is configuration.
      return choice.reason === ZOHO_BOOKS_REJECTIONS.entityMismatch
        ? unavailable(choice.reason)
        : transient(choice.reason);
    }

    const path = `${spec.path}/${issued.providerId}`;
    const result = await this.api.getPdf(
      choice.org.organizationId,
      path,
      { accept: "pdf" },
      { budget: this.currentShare() },
    );
    if (!result.ok) {
      if (result.error.kind === "budget_exhausted") return { status: "budget_spent" };
      return isDocumentFault(result.error)
        ? unavailable(result.error.reason)
        : transient(result.error.reason);
    }
    if (!hasPdfHeader(result.value.bytes)) return unavailable(ZOHO_BOOKS_REJECTIONS.pdfInvalid);
    return {
      status: "fetched",
      bytes: result.value.bytes,
      contentType: result.value.contentType,
      rehearsal: false,
    };
  }
}

function hasPdfHeader(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((byte, index) => bytes[index] === byte);
}
