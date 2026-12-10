import { describe, expect, it } from "vitest";
import { LAX_PRODUCT_NAMES } from "../src/product-names.js";

/**
 * The issuer, the identity contracts and the accounting domain may not import this package, so
 * each carries its own copy of the product names. These tests keep every copy equal to
 * `LAX_PRODUCT_NAMES`, the one table.
 */
describe("product names copied outside this package", () => {
  it("hosted sign-in uses the table for its account name, product chips and one-account note", async () => {
    const { HOSTED_COPY } = await import("../../auth/src/hosted-auth/copy.js");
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

  it("the signed-in device list names each product as the table does", async () => {
    const { DEVICE_LIST_PRODUCTS } = await import(
      "../../identity-contracts/src/account-device-products.js"
    );
    expect(DEVICE_LIST_PRODUCTS.map((product) => product.name)).toEqual([
      LAX_PRODUCT_NAMES.account,
      LAX_PRODUCT_NAMES.bid,
      LAX_PRODUCT_NAMES.shop,
      LAX_PRODUCT_NAMES.art,
    ]);
  });

  it("the data export names each product as the table does", async () => {
    const { SUBJECT_EXPORT_PRODUCT_INFO } = await import(
      "../../identity-contracts/src/subject-export.js"
    );
    expect(SUBJECT_EXPORT_PRODUCT_INFO.account.name).toBe(LAX_PRODUCT_NAMES.account);
    expect(SUBJECT_EXPORT_PRODUCT_INFO.bid.name).toBe(LAX_PRODUCT_NAMES.bid);
    // Shop and lax art share one controller, so the export names them together.
    expect(SUBJECT_EXPORT_PRODUCT_INFO.shop.name).toBe(
      `${LAX_PRODUCT_NAMES.shop} and ${LAX_PRODUCT_NAMES.art}`,
    );
  });
});
