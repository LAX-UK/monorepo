import { ArtistApplicationForm } from "@/components/artist-application/artist-application-form.client";
import { Button } from "@auction/ui/components/button";

export default function ShotsPage() {
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-10 px-6 py-16">
      <div className="flex items-baseline justify-between gap-4 border-t border-outline-variant py-5">
        <h3 className="m-0 font-headline text-lg font-medium text-on-surface">Your details</h3>
        <Button
          type="button"
          variant="underline"
          size="inline"
          className="px-1 text-sm font-medium"
        >
          Change<span className="sr-only"> your details</span>
        </Button>
      </div>
      <div id="application">
        <ArtistApplicationForm application={null} sentPath="/" />
      </div>
    </main>
  );
}
