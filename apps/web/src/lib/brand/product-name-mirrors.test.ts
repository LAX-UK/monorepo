import { HOSTED_COPY } from "@auction/auth";
import { LAX_PRODUCT_NAMES, legalOperatorSentence } from "@auction/branding";
import {
  DEVICE_LIST_PRODUCTS,
  LEGAL_DOCUMENT_PRODUCT_NAMES,
  SUBJECT_EXPORT_PRODUCT_INFO,
} from "@auction/identity-contracts";
import { describe, expect, it } from "vitest";

/**
 * The issuer and the identity contracts may not import `@auction/branding`, so each carries its
 * own copy of the product names. This app depends on all three, so a change to any copy runs
 * these tests and keeps every copy equal to `LAX_PRODUCT_NAMES`, the one table.
 */
describe("product names copied outside @auction/branding", () => {
  it("hosted sign-in uses the table for its account name, product chips and one-account note", () => {
    expect(HOSTED_COPY.accountName).toBe(LAX_PRODUCT_NAMES.account);
    expect(HOSTED_COPY.products.bid).toBe(LAX_PRODUCT_NAMES.bid);
    expect(HOSTED_COPY.products.shop).toBe(LAX_PRODUCT_NAMES.shop);
    expect(HOSTED_COPY.products.art).toBe(LAX_PRODUCT_NAMES.art);
    expect(HOSTED_COPY.oneAccountProducts).toEqual({
      bid: LAX_PRODUCT_NAMES.bid,
      shop: LAX_PRODUCT_NAMES.shop,
      art: LAX_PRODUCT_NAMES.art,
    });
  });

  it("hosted sign-in names the companies behind lax account as the legal-entity registry does", () => {
    expect(HOSTED_COPY.accountOperators).toBe(legalOperatorSentence("account"));
  });

  it("the signed-in device list names each product as the table does", () => {
    expect(DEVICE_LIST_PRODUCTS.map((product) => product.name)).toEqual([
      LAX_PRODUCT_NAMES.account,
      LAX_PRODUCT_NAMES.bid,
      LAX_PRODUCT_NAMES.shop,
      LAX_PRODUCT_NAMES.art,
    ]);
  });

  it("the data export names each product as the table does", () => {
    expect(SUBJECT_EXPORT_PRODUCT_INFO.account.name).toBe(LAX_PRODUCT_NAMES.account);
    expect(SUBJECT_EXPORT_PRODUCT_INFO.bid.name).toBe(LAX_PRODUCT_NAMES.bid);
    // Shop and lax art share one controller, so the export names them together.
    expect(SUBJECT_EXPORT_PRODUCT_INFO.shop.name).toBe(
      `${LAX_PRODUCT_NAMES.shop} and ${LAX_PRODUCT_NAMES.art}`,
    );
  });

  it("the legal documents name each product as the table does", () => {
    expect(LEGAL_DOCUMENT_PRODUCT_NAMES).toEqual(LAX_PRODUCT_NAMES);
  });
});
