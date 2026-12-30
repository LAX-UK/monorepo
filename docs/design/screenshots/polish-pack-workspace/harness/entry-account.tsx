declare global {
  interface Window {
    __path?: string;
  }
}
import { AccountFrame } from "@/components/shell/account-frame";
import { SIGN_IN_METHOD_ROW, SignInMethodRowText } from "@/components/sign-in-method-row";
import { buildAccountNav, buildProductBar } from "@/server/domain/account-nav.vm";
import { ListCard } from "@auction/ui/lax";
import { createRoot } from "react-dom/client";

/**
 * lax account's Security page header and "How you sign in" rows, in the real frame at the sizes
 * the shots are taken at, over a made-up person.
 */
const config = {
  bidPublicUrl: "https://lax.bid",
  laxArtPublicUrl: "https://lax.art",
  shopPublicUrl: "https://shop.lax.bid",
};
const support = {
  helpCentre: "https://lax.bid/faq",
  contact: "https://lax.bid/contact",
  terms: "https://lax.bid/terms",
  privacyPolicy: "https://lax.bid/privacy",
  legalIndex: "https://lax.bid/legal",
  cookies: "https://lax.bid/cookies",
};
const viewer = {
  displayName: "Alex Sample",
  name: "Alex Sample",
  email: "alex.sample@example.test",
  initials: "AS",
};

const security = (
  <>
    <header>
      <h1 className="font-headline text-lax-32 font-semibold tracking-tight text-on-surface">
        Security
      </h1>
      <p className="mt-2 text-sm text-on-surface-variant">
        How you sign in and the devices that are signed in.
      </p>
    </header>
    <ListCard>
      <li className={SIGN_IN_METHOD_ROW}>
        <SignInMethodRowText
          title="Password"
          status="Set"
          statusTone="success"
          detail="Last changed 3 months ago"
        />
      </li>
      <li className={SIGN_IN_METHOD_ROW}>
        <SignInMethodRowText
          title="Recovery email"
          status="Not set"
          detail="Add one to get back in"
        />
      </li>
    </ListCard>
  </>
);

(window as unknown as { mount: (id: string) => void }).mount = (id) => {
  window.__path = "/account/security";
  createRoot(document.getElementById("root") as HTMLElement).render(
    <AccountFrame
      viewer={viewer}
      nav={buildAccountNav({ support })}
      products={buildProductBar(config)}
      support={support}
    >
      {id === "account-security" ? security : null}
    </AccountFrame>,
  );
};
