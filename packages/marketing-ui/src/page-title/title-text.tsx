import type { ReactNode } from "react";
import { type MarketingPageTitleChip, TitleChip } from "./title-chip.js";
import type { TitleLookStyles } from "./title-look.js";

export type TitleTextContent = {
  title: string;
  breadcrumb?: ReactNode;
  eyebrow?: string | null | undefined;
  subtitle?: string | null | undefined;
  chip?: MarketingPageTitleChip | null | undefined;
  /** Byline or facts, one line each. */
  meta?: readonly string[] | undefined;
  actions?: ReactNode;
};

/** The words of a title: breadcrumb, eyebrow, heading, subtitle, facts, chip and actions. */
export function TitleText({
  content,
  styles,
  chipOnMedia,
}: {
  content: TitleTextContent;
  styles: TitleLookStyles;
  chipOnMedia: boolean;
}) {
  const { title, breadcrumb, eyebrow, subtitle, chip, meta, actions } = content;
  const lines = meta?.filter((line) => line.trim()) ?? [];
  return (
    <>
      {breadcrumb ? <div className={styles.breadcrumb}>{breadcrumb}</div> : null}
      {eyebrow ? <p className={styles.eyebrow}>{eyebrow}</p> : null}
      <h1 className={styles.title}>{title}</h1>
      {subtitle ? <p className={styles.subtitle}>{subtitle}</p> : null}
      {lines.length > 0 ? (
        <div className={styles.meta}>
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}
      {chip ? <TitleChip chip={chip} onMedia={chipOnMedia} /> : null}
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </>
  );
}
