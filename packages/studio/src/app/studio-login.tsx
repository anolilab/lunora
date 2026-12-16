import type { ReactElement } from "react";

import BrandMark from "../components/brand-mark";
import { useTheme } from "../components/theme-provider";
import type { createStudioI18n } from "../i18n/i18n-context";
import { useT } from "../i18n/i18n-context";
import { StudioI18nProvider } from "../i18n/i18n-provider";
import STUDIO_ROOT_CLASS from "../lib/theme-constants";
import { cn } from "../lib/utils";
import ConnectionForm from "./connection-form";
import ConnectionList from "./connection-list";
import type { ConnectionControls } from "./use-connections";

interface StudioLoginProps {
    readonly controls: ConnectionControls;
    /** The studio-scoped i18n instance (the app owns it; the login renders under the same provider). */
    readonly i18n: ReturnType<typeof createStudioI18n>;
}

/** Lives under {@link StudioI18nProvider} so `useT` resolves the studio strings. */
const StudioLoginCard = ({ controls }: { readonly controls: ConnectionControls }): ReactElement => {
    const t = useT();
    const { add, defaultUrl, fixed, list } = controls;
    let hint = list.length === 0 ? t("This page has no connections configured.") : t("Choose a connection.");

    if (!fixed) {
        hint = list.length === 0 ? t("Enter your admin token to access the studio.") : t("Choose a connection, or add one.");
    }

    return (
        <div className="flex w-full max-w-sm flex-col gap-5 rounded-xl border border-border bg-card p-7 shadow-lg" data-testid="lunora-studio-login">
            <div className="flex flex-col items-center gap-3 text-center">
                <div className="h-10 w-10 text-foreground">
                    <BrandMark />
                </div>
                <div className="flex flex-col gap-1">
                    <h1 className="text-base font-semibold text-foreground">{t("Connect to Lunora Studio")}</h1>
                    <p className="text-[13px] text-muted-foreground">{hint}</p>
                </div>
            </div>

            {list.length > 0 && <ConnectionList controls={controls} />}
            {!fixed && <ConnectionForm add={add} defaultUrl={defaultUrl} testId="lunora-studio-login" />}
        </div>
    );
};

/**
 * Full-page gate, shown while no connection is active: nothing was supplied by the page or
 * saved on this device, or the one this tab was using is gone. It asks rather than picks, so
 * the operator always knows which deployment they act on. Renders its own theme-scoped root
 * (mirroring `StudioShell`) so it's styled + localized without the rest of the app mounting.
 */
const StudioLogin = ({ controls, i18n }: StudioLoginProps): ReactElement => {
    const { resolvedTheme } = useTheme();

    return (
        <div
            className={cn(
                STUDIO_ROOT_CLASS,
                resolvedTheme === "dark" && "dark",
                // The card scrolls instead of clipping when a short screen cannot hold the form.
                "flex h-dvh overflow-y-auto bg-sidebar p-6 text-sm text-foreground *:m-auto",
            )}
            data-testid="lunora-studio-login-root"
        >
            <StudioI18nProvider i18n={i18n}>
                <StudioLoginCard controls={controls} />
            </StudioI18nProvider>
        </div>
    );
};

export default StudioLogin;
