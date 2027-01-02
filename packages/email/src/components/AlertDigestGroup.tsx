import { COLORS, FONT_STACK_BODY, FONT_STACK_HEADING } from "@auction/branding";
import { Heading, Img, Link, Section, Text } from "@react-email/components";
import type { AlertDigestGroup as Group } from "../templates/types/sale-alerts.js";
import { LotCover } from "./LotCover.js";
import { LotRow, LotRowLine } from "./LotRow.js";
import { MomentValue } from "./MomentValue.js";
import { darkClass } from "./dark-mode.js";
import { useLinkColor } from "./use-link-color.js";

/** One topic of a digest: its heading, the items under it, and a link to all when some are left out. */
export function AlertDigestGroup({
  group,
  showHeading = true,
}: {
  group: Group;
  /** False when the group is the whole email: its heading would only repeat the title. */
  showHeading?: boolean;
}) {
  const linkColor = useLinkColor();
  return (
    <Section style={wrap}>
      {showHeading ? (
        <Heading as="h2" className={darkClass("fg")} style={heading}>
          {group.heading}
        </Heading>
      ) : null}
      {group.subgroups.map((sub, i) => (
        <Section key={sub.label ?? `items-${i}`} style={subgroup}>
          {sub.label ? (
            <Text className={darkClass("fg")} style={label}>
              {sub.label}
            </Text>
          ) : null}
          {sub.criteria ? (
            <Text className={darkClass("secondary")} style={criteria}>
              {sub.criteria}
            </Text>
          ) : null}
          {sub.items.map((item) => (
            <LotRow
              href={item.url}
              key={item.url}
              picture={
                item.imageUrl && item.imageAlt ? (
                  <LotCover alt={item.imageAlt} href={item.url} src={item.imageUrl} />
                ) : item.imageUrl ? (
                  <Img alt="" height={72} src={item.imageUrl} style={thumb} width={72} />
                ) : null
              }
              title={item.title}
            >
              {item.subtitle ? <LotRowLine>{item.subtitle}</LotRowLine> : null}
              {item.moments?.map((entry) => (
                <LotRowLine key={entry.label}>
                  {entry.label} <MomentValue moment={entry.moment} />
                </LotRowLine>
              ))}
              {item.detail ? <LotRowLine>{item.detail}</LotRowLine> : null}
            </LotRow>
          ))}
        </Section>
      ))}
      {group.more ? (
        <Text style={more}>
          <Link href={group.more.url} style={{ color: linkColor, ...moreLink }}>
            {group.more.label}
          </Link>
        </Text>
      ) : null}
    </Section>
  );
}

const wrap = { margin: "8px 0 20px" };
const heading = {
  color: COLORS.ink,
  fontFamily: FONT_STACK_HEADING,
  fontSize: "18px",
  fontWeight: 600,
  lineHeight: "26px",
  margin: "0 0 8px",
};
const subgroup = { margin: "0 0 8px" };
const label = {
  color: COLORS.textPrimary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "14px",
  fontWeight: 600,
  lineHeight: "20px",
  margin: "0",
};
const criteria = {
  color: COLORS.textSecondary,
  fontFamily: FONT_STACK_BODY,
  fontSize: "13px",
  lineHeight: "20px",
  margin: "0 0 4px",
};
const thumb = { borderRadius: "4px", display: "block", margin: "0 0 8px" };
const more = { margin: "4px 0 0" };
const moreLink = {
  fontFamily: FONT_STACK_BODY,
  fontSize: "14px",
  fontWeight: 600,
  textDecoration: "underline",
};
