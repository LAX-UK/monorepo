import {
  legalDocumentNamesFor,
  legalDocumentTitlesFor,
} from "@auction/marketing-ui/legal/legal-document-names";

/** What lax bid calls its legal documents in links and menus (see `LEGAL_DOCUMENT_NAMES`). */
export const BID_DOCUMENT_NAMES = legalDocumentNamesFor("bid");

/** The full title of each of lax bid's legal documents, as its page heads them. */
export const BID_DOCUMENT_TITLES = legalDocumentTitlesFor("bid");
