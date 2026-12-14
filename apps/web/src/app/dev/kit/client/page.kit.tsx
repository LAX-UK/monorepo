import { LaxComponentSheet } from "@/components/admin/kit/lax-component-sheet";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import { ClientKitSheet } from "@auction/marketing-ui/kit";
import { TooltipProvider } from "@auction/ui/lax/tooltip";
import type { Metadata } from "next";

export const metadata: Metadata = metadataForPrivate(
  "Client kit",
  "The client workspace's elements and the shared public chrome in every state.",
);

/**
 * The client kit for review without staff access: the LAX system components at the client
 * density, then the client patterns of the shared packages (`@auction/marketing-ui/kit`).
 *
 * The file is `page.kit.tsx`, so this is a route only in `next dev` and in builds with
 * `LAX_STAFF_KIT_PAGES=1` (the test image); deploy and size builds contain no such page. The
 * staff sheet is at /admin/kit/staff, built the same way.
 */
export default function ClientKitReviewPage() {
  return (
    <TooltipProvider>
      <main data-lax-ui="" className="min-h-dvh bg-lax-page px-4 py-8 text-lax-fg md:px-8">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-6">
          <LaxComponentSheet densities={["client"]} />
          <ClientKitSheet />
        </div>
      </main>
    </TooltipProvider>
  );
}
