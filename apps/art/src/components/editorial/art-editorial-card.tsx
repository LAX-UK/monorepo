import { ArtEditorialLink } from "@/components/editorial/art-editorial-link";
import { ArtMediaImage } from "@/components/media/art-media-image";
import type { EditorialCardVm } from "@/lib/editorial/editorial-card.vm";
import {
  MarketingCardReveal,
  MarketingCardRow,
  MarketingEditorialCard,
  type MarketingEditorialCardProps,
} from "@auction/marketing-ui";
import { buttonVariants } from "@auction/ui/lax/button-variants";

type ArtEditorialCardProps = {
  card: EditorialCardVm;
  priority?: boolean;
  /** `wide` is for a lead that spans the content width; `portrait` for a tall rail card. */
  aspect?: MarketingEditorialCardProps["aspect"];
  /** `split` for a card alone in its row; `row` for a compact card in a stacked pair. */
  layout?: MarketingEditorialCardProps["layout"];
  /** Overrides the image `sizes` when the host knows the card's width (rails). */
  sizes?: string;
  /** `h2` when the cards follow the page title directly, with no section heading between. */
  titleAs?: MarketingEditorialCardProps["titleAs"];
  /** Leaves out the image and its placeholder; for a section where no card has an image. */
  textLed?: boolean;
};

const SIZES = {
  landscape: "(min-width: 64rem) 30vw, (min-width: 40rem) 45vw, 100vw",
  cover: "(min-width: 64rem) 30vw, (min-width: 40rem) 45vw, 100vw",
  portrait: "(min-width: 40rem) 20rem, 80vw",
  wide: "(min-width: 90rem) 1360px, 100vw",
  split: "(min-width: 48rem) 55vw, 100vw",
  row: "(min-width: 40rem) 12.5rem, 45vw",
} as const;

/**
 * Maps Art's editorial VM onto the shared card. CMS links go through `ArtEditorialLink`. The
 * heart slot stays empty until exhibitions and stories can be saved (no backend yet).
 */
export function ArtEditorialCard({
  card,
  priority = false,
  aspect = "landscape",
  layout = "stacked",
  sizes,
  titleAs,
  textLed = false,
}: ArtEditorialCardProps) {
  return (
    <MarketingEditorialCard
      data-testid="art-editorial-card"
      {...(titleAs ? { titleAs } : {})}
      aspect={aspect}
      layout={layout}
      href={card.href}
      linkAs={ArtEditorialLink}
      title={card.headline}
      kicker={[card.kicker, card.kickerDetail].filter((part): part is string => Boolean(part))}
      details={card.meta ? [card.meta] : []}
      {...(card.actions?.length
        ? {
            actions: card.actions.map((action, index) => (
              <ArtEditorialLink
                key={action.href}
                href={action.href}
                className={buttonVariants({
                  variant: index === 0 ? "primary" : "secondary",
                  size: "lg",
                })}
              >
                {action.label}
              </ArtEditorialLink>
            )),
          }
        : {})}
      {...(textLed
        ? {}
        : {
            media: (
              <ArtMediaImage
                src={card.imageUrl}
                alt=""
                label={card.kicker ?? "lax art"}
                sizes={sizes ?? (layout === "stacked" ? SIZES[aspect] : SIZES[layout])}
                priority={priority}
                className="absolute inset-0 size-full"
                imgClassName="object-cover"
              />
            ),
          })}
    />
  );
}

/**
 * Editorial cards in a row that recomposes for its count: one card spans the width with a wide
 * image, two sit side by side, three or more fill the grid.
 */
export function ArtEditorialCardGrid({
  cards,
  ariaLabel,
  priorityCount = 0,
  max,
  titleAs,
}: {
  cards: readonly EditorialCardVm[];
  ariaLabel: string;
  priorityCount?: number;
  /** Caps the row to whole rows (`marketingRowCap`); the host links to the rest. */
  max?: number;
  /** Heading level of the card titles; see `ArtEditorialCard`. */
  titleAs?: MarketingEditorialCardProps["titleAs"];
}) {
  return (
    <MarketingCardRow
      aria-label={ariaLabel}
      {...(max !== undefined ? { max } : {})}
      items={cards}
      getKey={(card) => card.key}
      renderItem={(card, layout, index) => (
        <MarketingCardReveal index={index}>
          <ArtEditorialCard
            card={card}
            layout={layout === "feature" ? "split" : "stacked"}
            priority={index < priorityCount}
            {...(titleAs ? { titleAs } : {})}
          />
        </MarketingCardReveal>
      )}
    />
  );
}
