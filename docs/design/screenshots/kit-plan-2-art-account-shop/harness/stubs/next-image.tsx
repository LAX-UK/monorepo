import type { ImgHTMLAttributes } from "react";

type Props = ImgHTMLAttributes<HTMLImageElement> & {
  src: string;
  fill?: boolean;
  priority?: boolean;
  quality?: number;
  placeholder?: string;
  blurDataURL?: string;
  unoptimized?: boolean;
};

/** `next/image` for the harness: a plain image (the fixtures' pictures are data URIs). */
export default function Image({
  fill,
  priority: _p,
  quality: _q,
  placeholder: _ph,
  blurDataURL: _b,
  unoptimized: _u,
  style,
  ...rest
}: Props) {
  const fillStyle = fill
    ? { position: "absolute" as const, inset: 0, width: "100%", height: "100%" }
    : {};
  // biome-ignore lint/a11y/useAltText: alt comes from the caller's props
  return <img {...rest} style={{ ...fillStyle, ...style }} />;
}
