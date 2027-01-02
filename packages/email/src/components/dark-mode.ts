/**
 * The designed dark version of every email. Shared components mark what they are with
 * `darkClass`, and `Layout` prints one stylesheet for those classes: under the media query that
 * Apple Mail follows, and under the attributes Outlook.com and the Outlook apps set on what they
 * recolour. Mail apps that read neither keep the light styles, which React Email writes inline.
 */
import {
  EMAIL_DARK,
  type EmailCategory,
  type LaxBrandProduct,
  emailAccentColorOnDark,
  emailLinkColorOnDark,
} from "@auction/branding";

export type DarkRole =
  /** The page around the card. */
  | "page"
  /** The card the email sits on. */
  | "card"
  | "fg"
  | "secondary"
  | "muted"
  /** A border in the line colour, or the soft one. */
  | "line"
  | "lineSoft"
  /** A rule drawn as a filled block. */
  | "lineFill"
  /** The sending product's accent, as a rule above the title or as the eyebrow dot. */
  | "accentRule"
  | "accentFill"
  | "button"
  | "quietButton"
  /** A lot's picture and the block behind it. */
  | "cover"
  | "logoLight"
  | "logoDark";

/** The class names that give an element its dark styles. */
export function darkClass(...roles: DarkRole[]): string {
  return roles.map(className).join(" ");
}

function className(role: DarkRole): string {
  return `lx-${role.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;
}

type Declarations = Readonly<Record<string, string>>;
type Rule = {
  selector: string;
  declarations: Declarations;
  /** Outlook marks a filled button's background, not its text, so the whole rule follows it. */
  filled?: boolean;
};

function rules(accent: string, link: string): Rule[] {
  const role = (name: DarkRole, declarations: Declarations, filled = false): Rule => ({
    selector: `.${className(name)}`,
    declarations,
    filled,
  });
  const page: Declarations = { "background-color": EMAIL_DARK.page, color: EMAIL_DARK.fg };
  return [
    role("page", page),
    // React Email puts the page's own styles on a cell inside <body>.
    { selector: `.${className("page")} > table > tbody > tr > td`, declarations: page },
    role("card", {
      "background-color": EMAIL_DARK.surface,
      "border-color": EMAIL_DARK.line,
      color: EMAIL_DARK.fg,
    }),
    // Links written without a class of their own, in any template.
    {
      selector: `.${className("card")} a:not([class])`,
      declarations: { color: link, "text-decoration": "underline" },
    },
    role("fg", { color: EMAIL_DARK.fg }),
    role("secondary", { color: EMAIL_DARK.secondary }),
    role("muted", { color: EMAIL_DARK.muted }),
    role("line", { "border-color": EMAIL_DARK.line }),
    role("lineSoft", { "border-color": EMAIL_DARK.lineSoft }),
    role("lineFill", { "background-color": EMAIL_DARK.line }),
    role("accentRule", { "border-top-color": accent }),
    role("accentFill", { "background-color": accent }),
    role(
      "button",
      {
        "background-color": EMAIL_DARK.ctaBg,
        "border-color": EMAIL_DARK.ctaBg,
        color: EMAIL_DARK.ctaOn,
      },
      true,
    ),
    role(
      "quietButton",
      {
        "background-color": EMAIL_DARK.surface,
        "border-color": EMAIL_DARK.line,
        color: EMAIL_DARK.fg,
      },
      true,
    ),
    role("cover", {
      "background-color": EMAIL_DARK.coverPaper,
      "border-color": EMAIL_DARK.coverEdge,
      color: EMAIL_DARK.secondary,
    }),
    role("logoLight", { display: "none" }),
    role("logoDark", { display: "block", "max-height": "none", overflow: "visible" }),
  ];
}

function css(selector: string, declarations: [string, string][]): string {
  if (declarations.length === 0) return "";
  const body = declarations.map(([property, value]) => `${property}:${value} !important`);
  return `${selector}{${body.join(";")}}`;
}

/** `[data-ogsc]` is set where Outlook changed a text colour, `[data-ogsb]` a background. */
function outlookCss({ selector, declarations, filled }: Rule): string {
  const all = Object.entries(declarations);
  const background = filled ? all : all.filter(([property]) => property === "background-color");
  const other = filled ? [] : all.filter(([property]) => property !== "background-color");
  return css(`[data-ogsc] ${selector}`, other) + css(`[data-ogsb] ${selector}`, background);
}

/** The one stylesheet of an email from `product` in `category`. */
export function darkStylesheet(product: LaxBrandProduct, category: EmailCategory): string {
  const list = rules(emailAccentColorOnDark(product, category), emailLinkColorOnDark(product));
  const media = list.map((rule) => css(rule.selector, Object.entries(rule.declarations)));
  return [
    ":root{color-scheme:light dark;supported-color-schemes:light dark}",
    `@media (prefers-color-scheme:dark){${media.join("")}}`,
    list.map(outlookCss).join(""),
  ].join("");
}
