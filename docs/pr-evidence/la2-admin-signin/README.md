# LA2 part 1: LAX Admin sign-in error notice

Screenshots of the sign-in error page (`app/login/page.tsx`) using the kit `Notice`, at 1440 and 375 px, light and dark:

- `signin-error-two-step-*`: two-step verification required (both actions).
- `signin-error-no-access-*`: no staff access (one action).

With no `error` the page redirects to the identity provider, so it has no idle or busy view to capture.

The three loading routes (framing, delivery regions, featured on home) are not part of this PR. They follow in a separate PR after a kit skeleton extension, so their screenshots are not included.
