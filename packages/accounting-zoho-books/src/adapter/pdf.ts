import type {
  AccountingDocument,
  DocumentPdfPort,
  IssuedDocument,
  PdfOutcome,
} from "@auction/accounting-domain";
import { type ZohoApi, orgFor } from "./api.js";
import { KIND_SPECS } from "./kinds.js";
import type { ZohoOrgConfigs } from "./org-config.js";
import { ZOHO_BOOKS_REJECTIONS } from "./rejections.js";

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

const unavailable = (reason: string): PdfOutcome => ({ status: "unavailable", reason });

/**
 * The Books PDF of an issued invoice or credit note (`GET <kind path>/<id>?accept=pdf`), so LAX
 * keeps its own copy. Only a read: it works in every write mode and sends nothing to Books but the
 * request for the page. The document is asked for in its own organisation, by the identity Books
 * gave it. Anything that does not come back as a PDF is `unavailable` (nothing is stored; the copy
 * is fetched again on a later tick), with a reason that never carries Books' text.
 */
export class ZohoDocumentPdfGateway implements DocumentPdfPort {
  constructor(
    private readonly api: ZohoApi,
    private readonly orgs: ZohoOrgConfigs,
  ) {}

  async fetchPdf(document: AccountingDocument, issued: IssuedDocument): Promise<PdfOutcome> {
    if (document.kind !== "invoice" && document.kind !== "credit_note") {
      return unavailable(ZOHO_BOOKS_REJECTIONS.pdfNotAvailable);
    }
    const choice = orgFor(this.orgs, document);
    if (!choice.ok) return unavailable(choice.reason);

    const path = `${KIND_SPECS[document.kind].path}/${issued.providerId}`;
    const result = await this.api.getPdf(choice.org.organizationId, path, { accept: "pdf" });
    if (!result.ok) return unavailable(result.error.reason);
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
