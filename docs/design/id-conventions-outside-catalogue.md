# ID conventions outside the catalogue flip

Status: design, not built. Split out on 2026-11-22 from the
[Zoho catalogue master design](zoho-catalogue-master.md), where it was PR 6, so that note covers only
the catalogue flip. Nothing here depends on PRs 1 to 5 of that design, and nothing there depends on
this.

The owners' "ID Logic & Naming Conventions" are locked. Rules 7 to 10 (deal names, document names,
storage instructions, printing jobs) are not part of which system is master for the catalogue. The
coverage of each rule against today's code, with file and line, is in
[section 10.1 of the catalogue master design](zoho-catalogue-master.md#101-rule-by-rule), rows 7 to 10.

## Scope

| Rule | Gap today | Change |
| --- | --- | --- |
| 7. Deal name | Entity clients get a person's surname or nothing; Part-Exchange, Commission / Placement and Auction Consignment have no producer; the ` +N` suffix and the reference fallback are not in the rule. | Entity client names in `clientLabel`; all five deal types wired to their flows (a Bid consignment is Auction Consignment); owner decision on the ` +N` suffix and the reference fallback (catalogue master design, question 9.10). |
| 8. Document name | The third part is the shop order reference, not a stock code or SKU; eight of nine document types have no caller. | Stock code or SKU in the third part; every document type named with `formatDocumentName`. |
| 9. Storage instruction | No `STO` number, sequence or action; prints have no move history. | `STO-<YY>-<####>` with ADD / REMOVE / MOVE / RELEASE over `artwork_location_move` and print storage. |
| 10. Printing job | No `PRN` job, number or action list. | `PRN-<YY>-<####>` with PRINT / REPRINT / QC / FRAME. |

## Acceptance

Pure tests for each format; every producer listed in rows 7 to 10 of the coverage table emits the
convention; existing names on past deals and documents are not rewritten.

## Open questions

- The ` +N` suffix for a multi-work deal and the reference fallback for works without a stock code
  (catalogue master design, question 9.10).
- Whether `STO` and `PRN` numbers are needed on paper documents only, or also as records staff can
  search in LAX Admin.
