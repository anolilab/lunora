import type { ReactElement } from "react";

import { Auth } from "./Auth";
import { authClient } from "./auth-client";
import { Dashboard } from "./Dashboard";

export const App = (): ReactElement => {
    const session = authClient.useSession();

    if (session.isPending) {
        return <p style={{ margin: "4rem auto", textAlign: "center" }}>Loading…</p>;
    }

    return session.data ? <Dashboard /> : <Auth />;
};
