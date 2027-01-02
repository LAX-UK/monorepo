import { emailLinkColor } from "@auction/branding";
import { useContext } from "react";
import { EmailProductContext } from "../email-product.js";

/** The light link colour of the product the email is from; dark comes from the stylesheet. */
export function useLinkColor(): string {
  return emailLinkColor(useContext(EmailProductContext));
}
