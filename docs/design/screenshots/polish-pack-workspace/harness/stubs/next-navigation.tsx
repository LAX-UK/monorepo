// A stand-in for next/navigation: the harness is one static page, so the path is a setting.
declare global {
  interface Window {
    __path?: string;
  }
}
export const usePathname = () => window.__path ?? "/";
export const useSearchParams = () => new URLSearchParams();
export const useRouter = () => ({
  refresh() {},
  push() {},
  replace() {},
  back() {},
  prefetch() {},
});
export const redirect = () => {
  throw new Error("redirect");
};
export const notFound = () => {
  throw new Error("notFound");
};
