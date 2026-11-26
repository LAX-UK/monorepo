"use server";

import { getWriteContainer } from "@/lib/data/write-container.server";
import {
  type ActionResult,
  actionFailure,
  actionSuccess,
  firstZodErrorMessage,
  zodErrorToFieldErrors,
} from "@/lib/forms/form-result";
import { instrumentServerAction } from "@/lib/observability/instrument-server-action";
import { type AuctionsSignInDetailsInput, auctionsSignInDetailsSchema } from "@auction/validators";
import { revalidatePath } from "next/cache";

/** Saves the name and mobile LAX Auctions needs to the person's LAX profile. */
export async function saveAuctionsSignInDetailsAction(
  input: AuctionsSignInDetailsInput,
): Promise<ActionResult<void>> {
  return instrumentServerAction("saveAuctionsSignInDetailsAction", async () => {
    const parsed = auctionsSignInDetailsSchema.safeParse(input);
    if (!parsed.success) {
      return actionFailure(firstZodErrorMessage(parsed.error), zodErrorToFieldErrors(parsed.error));
    }
    const { profile } = getWriteContainer();
    const r = await profile.updateProfile(parsed.data);
    if (!r.ok) {
      return actionFailure(r.message, undefined, r.status);
    }
    revalidatePath("/dashboard/settings/profile");
    return actionSuccess();
  });
}
