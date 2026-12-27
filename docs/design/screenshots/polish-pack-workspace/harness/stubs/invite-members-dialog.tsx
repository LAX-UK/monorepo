// Draws the real button only; the dialog behind it is not part of these pictures.
import { Button } from "@auction/ui/lax/button";
import { Plus } from "lucide-react";
export function InviteMembersButton() {
  return (
    <Button variant="primary">
      <Plus aria-hidden className="size-4" />
      Invite members
    </Button>
  );
}
