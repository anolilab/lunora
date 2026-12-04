// One page for the flows that need an app-side option or call: identity, experiment and IAB.
// Selected by ?flow=identity | experiment | iab. Without a flow it renders the plain banner.
import { createRoot } from "react-dom/client";
import { defineExperiment } from "@c15t/core";
import { ConsentBanner, ConsentDialog, ConsentDialogLink, ConsentProvider, hosted, useIdentify } from "@c15t/react";
import { IABConsentBanner, IABConsentDialog, IABProvider } from "@c15t/react/iab";
import "@c15t/react/styles.css";
import "@c15t/react/iab/styles.css";

const flow = new URLSearchParams(location.search).get("flow") ?? "plain";
const mode = hosted({ backendURL: "/c15t" });
const consentCategories = ["necessary", "experience", "functionality", "marketing", "measurement"];

// Test-only CMP id. Not registered with IAB Europe; a deployment uses its own.
const TEST_CMP_ID = 1234;
const TEST_SUBJECT = "capture-user-1";

const experiment = defineExperiment({
    id: "banner-shape",
    arms: { wall: { prompt: { variant: "wall" } } },
    arm: "wall",
});

// Sign-in stand-in: fetches a token the way an app would after its own login, then calls the public identify().
const SignIn = () => {
    const identify = useIdentify();
    return (
        <button
            type="button"
            onClick={async () => {
                const { token } = await (await fetch(`/__test/identity-token?sub=${TEST_SUBJECT}`)).json();
                await identify({ externalId: TEST_SUBJECT, identityProvider: "capture-idp", identityToken: token });
            }}
        >
            Sign in
        </button>
    );
};

const Page = () => (
    <main>
        <h1>capture page</h1>
        <ConsentDialogLink>Privacy settings</ConsentDialogLink>
        {flow === "identity" ? <SignIn /> : null}
    </main>
);

const options = { mode, consentCategories, ...(flow === "experiment" ? { experiment } : {}) };

createRoot(document.getElementById("root")).render(
    <ConsentProvider options={options}>
        {flow === "iab" ? (
            <IABProvider cmpId={TEST_CMP_ID}>
                <Page />
                <IABConsentBanner />
                <IABConsentDialog />
            </IABProvider>
        ) : (
            <>
                <Page />
                <ConsentBanner />
                <ConsentDialog />
            </>
        )}
    </ConsentProvider>,
);
