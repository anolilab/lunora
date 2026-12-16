import type { AdminTokenIdentity } from "@lunora/client";
import type { ReactElement } from "react";
import { lazy, Suspense, useState } from "react";

import { Button } from "../components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { useClientQuery } from "../hooks/use-admin-query";
import useStudioClient from "../hooks/use-studio-client";
import type { TFunction } from "../i18n/i18n-context";
import { useT } from "../i18n/i18n-context";
import { formatTimestamp } from "../lib/internal";
import ConnectionList from "./connection-list";
import type { ConnectionControls } from "./use-connections";

/** Kept out of the first load: most sessions never add a connection. */
const ConnectionForm = lazy(() => import("./connection-form"));

const describeIdentity = (identity: AdminTokenIdentity, t: TFunction): string => {
    if (identity.kind === "root") {
        return t("Root admin token");
    }

    return identity.kind === "gate" ? t("Signed in through the deployment's admin gate") : t("Named token {name}", { name: identity.name });
};

/** What the deployment says about the credential in use, so an operator knows its reach before acting on it. */
const ActiveToken = (): ReactElement => {
    const t = useT();
    const client = useStudioClient();
    const { data, error } = useClientQuery(["lunora-admin-token-identity"], async () => client.getAdminTokenIdentity());

    return (
        <div className="flex min-h-8 flex-col gap-0.5 text-[11px] text-muted-foreground" data-testid="dash-connection-token">
            {error !== null && <p className="text-destructive">{t("Couldn't read this token's details: {message}", { message: error })}</p>}
            {error === null && data === undefined && <p>{t("Reading this token's details…")}</p>}
            {data !== undefined && <p className="text-foreground">{describeIdentity(data, t)}</p>}
            {data?.kind === "named" && (
                <>
                    <p>{data.scopes.length === 0 ? t("No extra scopes") : t("Scopes: {scopes}", { scopes: data.scopes.join(", ") })}</p>
                    <p>{data.expiresAt === undefined ? t("Never expires") : t("Expires {date}", { date: formatTimestamp(data.expiresAt) })}</p>
                </>
            )}
        </div>
    );
};

/** The header's name for the deployment on screen, and the way to another one. */
const ConnectionSwitcher = ({ controls, name }: { readonly controls: ConnectionControls; readonly name: string }): ReactElement => {
    const t = useT();
    const [adding, setAdding] = useState(false);

    return (
        <Popover
            onOpenChange={() => {
                setAdding(false);
            }}
        >
            <PopoverTrigger
                aria-label={t("Connection: {name}", { name })}
                className="flex h-8 min-w-0 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50"
                data-testid="dash-connection"
                title={name}
            >
                <span className="max-w-28 truncate sm:max-w-48">{name}</span>
                <svg
                    aria-hidden="true"
                    className="size-3.5 shrink-0 text-muted-foreground"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.7}
                    viewBox="0 0 24 24"
                >
                    <path d="m8 9 4-4 4 4M8 15l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
            </PopoverTrigger>
            <PopoverContent className="flex w-80 flex-col gap-3 *:shrink-0">
                <ActiveToken />
                <ConnectionList controls={controls} />
                {!controls.fixed &&
                    (adding ? (
                        <Suspense fallback={null}>
                            <ConnectionForm add={controls.add} defaultUrl={controls.defaultUrl} testId="dash-connection-add" />
                        </Suspense>
                    ) : (
                        <Button
                            data-testid="dash-connection-add"
                            onClick={() => {
                                setAdding(true);
                            }}
                            size="sm"
                            type="button"
                            variant="outline"
                        >
                            {t("Add connection")}
                        </Button>
                    ))}
            </PopoverContent>
        </Popover>
    );
};

export default ConnectionSwitcher;
