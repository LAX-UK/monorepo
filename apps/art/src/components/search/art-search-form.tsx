import { SEARCH_QUERY_MAX_LENGTH } from "@/lib/search/search-params";
import { MarketingCloseIcon, MarketingSearchIcon } from "@auction/marketing-ui";
import { cn } from "@auction/ui";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import Link from "next/link";

type ArtSearchFormProps = {
  defaultValue: string;
  className?: string;
};

/**
 * Pill search field (Figma `886:18755`). A plain GET form so search works before hydration and
 * without JavaScript; clearing is a link back to the empty search page for the same reason.
 */
export function ArtSearchForm({ defaultValue, className }: ArtSearchFormProps) {
  return (
    <form action="/search" method="get" className={cn("flex w-full items-center gap-3", className)}>
      <Field
        label="Search artists, artworks, exhibitions and stories"
        labelHidden
        optional
        quiet
        id="art-search-query"
        className="min-w-0 flex-1"
      >
        <TextInput
          name="q"
          type="search"
          size="lg"
          enterKeyHint="search"
          defaultValue={defaultValue}
          maxLength={SEARCH_QUERY_MAX_LENGTH}
          placeholder="Search artist or artwork"
          autoComplete="off"
          leading={<MarketingSearchIcon className="text-on-surface-variant" />}
          trailing={
            defaultValue ? (
              <ButtonLink
                Link={Link}
                variant="ghost"
                size="icon-sm"
                className="-mr-2 rounded-full text-on-surface-variant"
                href="/search"
                aria-label="Clear search"
              >
                <MarketingCloseIcon />
              </ButtonLink>
            ) : undefined
          }
          boxClassName="min-h-14 rounded-full border-transparent bg-surface-container px-4"
          className="font-body text-base"
          data-testid="art-search-input"
        />
      </Field>
      <Button variant="primary" size="lg" className="hidden lg:inline-flex" type="submit">
        Search
      </Button>
    </form>
  );
}
