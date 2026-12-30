/** `next/navigation` for the harness: nothing navigates. */
export const usePathname = () => "/";
export const useSearchParams = () => new URLSearchParams();
export const useRouter = () => ({
  push() {},
  replace() {},
  refresh() {},
  back() {},
  prefetch() {},
});
export const redirect = () => undefined;
export const notFound = () => undefined;
