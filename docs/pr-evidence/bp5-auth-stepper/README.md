# BP5: sign-in, set-password and onboarding on the kit stepper, screenshots

Screens changed by this PR at 1440 (full page) and 375 (phone viewport), light and dark, named
`<screen>-<width>-<theme>.png`. They use fixture data only (a made-up organisation, "Northbank
Gallery", and made-up passwords); no real personal data. The real components render on a
temporary fixture page that is not part of the PR; step bodies and the sign-up persona choices
are stand-ins, so the progress, stepper and form chrome are what to look at.

| Screen | What it shows |
| --- | --- |
| `sign-up-persona-*` | Sign-up account-type step: `StepperProgress` ("Step 1 of 2 · Account type") |
| `set-password-empty-*` | Set-password form before any input |
| `set-password-invalid-*` | After a failed Save: error summary on top, inline error on each of the two fields |
| `set-password-valid-*` | Both fields filled and matching |
| `org-step-type-*`, `org-step-details-*`, `org-step-documents-*`, `org-step-connect-*`, `org-step-identity-*` | Organisation onboarding at each step: progress line with the time hint, then the step list (from 1024 px; on a phone the list opens from the icon) |
| `org-step-list-sheet-375-*` | Phone step list open in the bottom drawer, with the sidebar notes |
| `identity-why-*`, `identity-verify-*` | Identity onboarding progress ("Step 1 of 2 · Why verify · ~1 min", "Up next: Verify") |
| `identity-lot-chip-*` | The featured-lot line on the identity intro: lot picture beside a `StatusBadge` |

Not captured: the real sign-up form with its server round trips, and the identity provider
screens, which need live services.

## Files
- `identity-lot-chip-1440-dark.png`
- `identity-lot-chip-1440-light.png`
- `identity-lot-chip-375-dark.png`
- `identity-lot-chip-375-light.png`
- `identity-verify-1440-dark.png`
- `identity-verify-1440-light.png`
- `identity-verify-375-dark.png`
- `identity-verify-375-light.png`
- `identity-why-1440-dark.png`
- `identity-why-1440-light.png`
- `identity-why-375-dark.png`
- `identity-why-375-light.png`
- `org-step-connect-1440-dark.png`
- `org-step-connect-1440-light.png`
- `org-step-connect-375-dark.png`
- `org-step-connect-375-light.png`
- `org-step-details-1440-dark.png`
- `org-step-details-1440-light.png`
- `org-step-details-375-dark.png`
- `org-step-details-375-light.png`
- `org-step-documents-1440-dark.png`
- `org-step-documents-1440-light.png`
- `org-step-documents-375-dark.png`
- `org-step-documents-375-light.png`
- `org-step-identity-1440-dark.png`
- `org-step-identity-1440-light.png`
- `org-step-identity-375-dark.png`
- `org-step-identity-375-light.png`
- `org-step-list-sheet-375-dark.png`
- `org-step-list-sheet-375-light.png`
- `org-step-type-1440-dark.png`
- `org-step-type-1440-light.png`
- `org-step-type-375-dark.png`
- `org-step-type-375-light.png`
- `set-password-empty-1440-dark.png`
- `set-password-empty-1440-light.png`
- `set-password-empty-375-dark.png`
- `set-password-empty-375-light.png`
- `set-password-invalid-1440-dark.png`
- `set-password-invalid-1440-light.png`
- `set-password-invalid-375-dark.png`
- `set-password-invalid-375-light.png`
- `set-password-valid-1440-dark.png`
- `set-password-valid-1440-light.png`
- `set-password-valid-375-dark.png`
- `set-password-valid-375-light.png`
- `sign-up-persona-1440-dark.png`
- `sign-up-persona-1440-light.png`
- `sign-up-persona-375-dark.png`
- `sign-up-persona-375-light.png`
