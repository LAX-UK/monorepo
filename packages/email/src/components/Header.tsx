import { COLORS, EMAIL_SITE_URL, type LaxBrandProduct } from "@auction/branding";
import { Link, Section } from "@react-email/components";
import { Lockup } from "./Lockup.js";

/**
 * The lockup of the product that sends the email. Only Bid's links home: the hosted email
 * assets and `EMAIL_SITE_URL` belong to lax bid.
 */
export function Header({ product }: { product: LaxBrandProduct }) {
  const image = <Lockup product={product} style={img} />;
  return (
    <Section style={product === "bid" ? section : { ...section, margin: "0 0 24px" }}>
      {product === "bid" ? (
        <Link href={EMAIL_SITE_URL} style={logoLink}>
          {image}
        </Link>
      ) : (
        <div style={logoLink}>{image}</div>
      )}
      {/* The gold rule is lax bid's auction mark; other products' headers end at the lockup. */}
      {product === "bid" ? <div style={goldRule} /> : null}
    </Section>
  );
}

const section = {
  margin: "0 0 8px",
  textAlign: "center" as const,
};

const logoLink = {
  display: "inline-block",
  textDecoration: "none",
};

const img = {
  border: 0,
  display: "block",
  height: "auto",
  margin: "0 auto",
  maxWidth: "100%",
  outline: "none",
};

const goldRule = {
  backgroundColor: COLORS.gold,
  height: "2px",
  margin: "16px auto 0",
  maxWidth: "120px",
  width: "100%",
};
