import type { ReactElement } from "react";

/**
 * What a LAX Admin page renders once its data is in. A page draws its loading screen as the
 * fallback of a `Suspense` and awaits nothing before it; its work is in an async body under the
 * boundary. This takes the body from the boundary the page returns, checks the fallback is there,
 * and runs the body with the same props.
 */
export async function pageBody<Props extends object>(
  page: (props: Props) => unknown,
  props: Props,
): Promise<unknown> {
  const boundary = page(props) as ReactElement<{
    fallback: ReactElement;
    children: ReactElement<Props>;
  }>;
  if (!boundary.props.fallback) throw new Error("the page has no loading fallback");
  const body = boundary.props.children;
  return (body.type as (props: Props) => Promise<unknown>)(body.props);
}
