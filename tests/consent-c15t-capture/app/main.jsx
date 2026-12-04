import { createRoot } from "react-dom/client";
import { ConsentBanner, ConsentDialog, ConsentDialogLink, ConsentProvider, hosted } from "@c15t/react";
import "@c15t/react/styles.css";

// Mirrors the docs-site shape: same-origin sub-path, no absolute API URL.
const mode = hosted({ backendURL: "/c15t" });
// The client projects the policy scope onto these; without them only "necessary" renders.
const consentCategories = ["necessary", "experience", "functionality", "marketing", "measurement"];

createRoot(document.getElementById("root")).render(
    <ConsentProvider options={{ mode, consentCategories }}>
        <main>
            <h1>capture page</h1>
            <ConsentDialogLink>Privacy settings</ConsentDialogLink>
        </main>
        <ConsentBanner />
        <ConsentDialog />
    </ConsentProvider>,
);
