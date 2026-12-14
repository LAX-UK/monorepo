import { emailSubjects } from "@auction/branding";
import { describe, expect, it } from "vitest";
import { EMAIL_TEMPLATE_LABELS as emailTemplateLabels } from "./template-labels.js";
import * as accountExists from "./templates/account-exists.js";
import * as bidInvoice from "./templates/bid-invoice-issued.js";
import * as invite from "./templates/invite.js";
import * as resetPassword from "./templates/reset-password.js";
import * as shopInvoice from "./templates/shop-invoice-issued.js";
import * as shopReceipt from "./templates/shop-order-receipt.js";
import * as shopRefund from "./templates/shop-refund-issued.js";

const OLD_NAMES = /\bLAX (Bid|Shop|Account|Art)\b|(?<![\w@./-])lax\.(bid|art)(?![\w/-])/;

describe("product names in email subjects", () => {
  it("names every product in plain lower case in the shared account subjects", () => {
    for (const subject of Object.values(emailSubjects)) {
      expect(subject).not.toMatch(OLD_NAMES);
    }
    expect(emailSubjects.passwordChanged).toBe("Your lax account password was changed");
    expect(emailSubjects.newDeviceLogin).toBe("New sign-in to your lax account");
    expect(emailSubjects.accountDeletionCompleted).toBe("Your lax account was deleted");
  });

  it("uses lower case names in template subjects", () => {
    const vars = { invoiceNumber: "INV-1" } as never;
    expect(bidInvoice.subject(vars)).toBe("Your invoice INV-1 from lax bid");
    expect(shopInvoice.subject(vars)).toBe("Your invoice INV-1 from lax shop");
    expect(shopReceipt.subject).toBe("Your lax shop order confirmation");
    expect(shopRefund.subject).toBe("Your lax shop refund");
    expect(resetPassword.subject).toBe("Reset your lax account password");
    expect(invite.subject).toBe("You're invited to lax bid");
    expect(accountExists.subject).toBe("You already have a lax account");
  });

  it("keeps staff template labels free of the old forms", () => {
    for (const label of Object.values(emailTemplateLabels)) {
      expect(label).not.toMatch(OLD_NAMES);
    }
    expect(emailTemplateLabels["art-enquiry-received"]).toBe("lax art enquiry received");
  });
});
