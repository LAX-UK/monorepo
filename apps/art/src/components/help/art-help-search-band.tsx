import { HELP_ROUTE } from "@/lib/help/help.vm";
import { MarketingCloseIcon, MarketingSearchIcon } from "@auction/marketing-ui";
import { HELP_SEARCH_MAX_LENGTH } from "@auction/shop-contracts";
import { Button } from "@auction/ui/lax/button";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { Field } from "@auction/ui/lax/field";
import { TextInput } from "@auction/ui/lax/input";
import Link from "next/link";

type ArtHelpSearchBandProps = {
  /** The term in the URL, shown in the field. */
  query: string;
  /** The index owns the page's `h1`; on an answer page the question does, so the band is a paragraph. */
  titleAs: "h1" | "p";
};

/**
 * "Find your answer here" title and search field that open every Help page (Figma `923:13696`).
 * A plain GET form, so search works before hydration and without JavaScript.
 */
export function ArtHelpSearchBand({ query, titleAs: Title }: ArtHelpSearchBandProps) {
  return (
    <div className="flex min-h-[240px] flex-col items-center justify-center gap-8 px-4 py-8 text-center lg:min-h-[300px]">
      <Title className="font-headline text-[length:var(--text-title-section)] font-semibold leading-[1.2] text-on-surface">
        Find your answer here
      </Title>
      <search className="w-full max-w-[700px]">
        <form action={HELP_ROUTE} method="get" className="flex items-center gap-2">
          <Field
            id="help-search-query"
            label="Search the Help centre"
            labelHidden
            optional
            quiet
            className="min-w-0 flex-1"
          >
            <TextInput
              name="q"
              type="search"
              size="lg"
              enterKeyHint="search"
              defaultValue={query}
              maxLength={HELP_SEARCH_MAX_LENGTH}
              placeholder="Search"
              autoComplete="off"
              leading={
                <MarketingSearchIcon className="pointer-events-none shrink-0 text-on-surface-variant" />
              }
              boxClassName="h-16"
              className="text-left font-body text-lg"
              data-testid="help-search-input"
            />
          </Field>
          {query ? (
            <ButtonLink
              Link={Link}
              variant="ghost"
              size="icon-lg"
              className="shrink-0 rounded-full"
              href={HELP_ROUTE}
              aria-label="Clear search"
            >
              <MarketingCloseIcon />
            </ButtonLink>
          ) : null}
          <Button variant="primary" size="lg" className="shrink-0" type="submit">
            Search
          </Button>
        </form>
      </search>
    </div>
  );
}
