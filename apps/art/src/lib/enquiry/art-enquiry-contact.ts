import type { ArtViewerState } from "@/lib/art-viewer-state";

export type ArtEnquiryContact = {
  name: string;
  email: string;
  phone: string;
  /** A signed-in visitor's sign-out address: the enquiry is then sent as their account. */
  signOutHref?: string;
};

const GUEST_CONTACT: ArtEnquiryContact = { name: "", email: "", phone: "" };

/**
 * The contact an enquiry form starts from. A guest types their own details; a signed-in visitor's
 * come from their account, with the sign-out address that makes the form show "Sending as" in
 * place of the name and email fields. Every enquiry form builds its contact here.
 *
 * An account with no name is shown by its email (the header's display name), which is not a name:
 * it is left blank so the form still asks for one.
 */
export function toArtEnquiryContact(viewer: ArtViewerState): ArtEnquiryContact {
  if (viewer.kind !== "authenticated") return { ...GUEST_CONTACT };
  const email = viewer.email ?? "";
  const displayName = (viewer.displayName ?? "").trim();
  return {
    name: displayName === email.trim() ? "" : displayName,
    email,
    phone: viewer.verifiedPhone ?? "",
    signOutHref: viewer.logoutHref,
  };
}
