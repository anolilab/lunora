import type { ReactElement } from "react";
import { useState } from "react";

import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import { useClientQuery } from "../../hooks/use-admin-query";
import { useAuthConfig } from "../../hooks/use-auth-config";
import useStudioClient from "../../hooks/use-studio-client";
import { useT } from "../../i18n/i18n-context";
import { formatTimestamp } from "../../lib/internal";
import { AuthPager } from "./auth-pager";
import { ConfirmDialog } from "./organization-dialogs";

const PAGE_SIZE = 50;

/** One row of `listAuthOAuthConsents`, as `@lunora/auth`'s `AuthOAuthConsent` sends it. */
interface ConsentRow {
    readonly clientId: string;
    readonly clientName: null | string;
    readonly createdAt: null | number;
    readonly id: string;
    readonly lastTokenAt: null | number;
    readonly redirectUris: ReadonlyArray<string>;
    readonly referenceId: null | string;
    readonly scopes: ReadonlyArray<string>;
    readonly userEmail: null | string;
    readonly userId: null | string;
}

/** The hosts a client is sent back to. A client picks its own name, so this is what tells two apart. */
const redirectHosts = (redirectUris: ReadonlyArray<string>): string =>
    [...new Set(redirectUris.map((uri) => (URL.canParse(uri) ? new URL(uri).host || uri : uri)))].join(", ");

/**
 * The apps people have connected through the app's OAuth provider, one row per consent, each of
 * which can be disconnected. The auth store is HTTP-only, so this is a paged read and no live one.
 */
const ConnectedAppsPanel = (): ReactElement => {
    const client = useStudioClient();
    const t = useT();
    const { config, ready } = useAuthConfig();
    const enabled = config.capabilities.oauthProvider;
    const [offset, setOffset] = useState<number>(0);
    const [disconnecting, setDisconnecting] = useState<ConsentRow | undefined>(undefined);
    const consentsQuery = useClientQuery(["lunora-auth-oauth-consents", offset], () => client.listAuthOAuthConsents({ limit: PAGE_SIZE, offset }), { enabled });
    const { error } = consentsQuery;
    const consents = consentsQuery.data?.rows as ConsentRow[] | undefined;

    if (ready && !enabled) {
        return (
            <EmptyState
                description={t("Add an OAuth provider plugin to let people connect other apps to their account.")}
                testId="connected-apps-disabled"
                title={t("The OAuth provider is not enabled")}
            />
        );
    }

    return (
        <div className="flex flex-col gap-4" data-testid="connected-apps">
            {error !== null && (
                <p className="text-sm text-destructive" data-testid="connected-apps-error" role="alert">
                    {error}
                </p>
            )}

            {consents?.length === 0 && <EmptyState testId="connected-apps-empty" title={t("No connected apps.")} />}

            {consents !== undefined && consents.length > 0 && (
                <Card className="overflow-hidden py-0">
                    <CardContent className="px-0">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>{t("App")}</TableHead>
                                    <TableHead>{t("Person")}</TableHead>
                                    <TableHead>{t("Reference")}</TableHead>
                                    <TableHead>{t("Permissions")}</TableHead>
                                    <TableHead>{t("Connected")}</TableHead>
                                    <TableHead>{t("Last token")}</TableHead>
                                    <TableHead aria-label={t("Actions")} />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {consents.map((consent) => (
                                    <TableRow data-testid={`connected-app-${consent.id}`} key={consent.id}>
                                        <TableCell>
                                            <div>{consent.clientName ?? consent.clientId}</div>
                                            <div className="font-mono text-xs text-muted-foreground">{redirectHosts(consent.redirectUris)}</div>
                                        </TableCell>
                                        <TableCell>{consent.userEmail ?? consent.userId ?? "—"}</TableCell>
                                        <TableCell className="font-mono text-xs">{consent.referenceId ?? "—"}</TableCell>
                                        <TableCell className="font-mono text-xs">{consent.scopes.join(" ")}</TableCell>
                                        <TableCell className="text-muted-foreground tabular-nums">
                                            {consent.createdAt === null ? "—" : formatTimestamp(consent.createdAt)}
                                        </TableCell>
                                        <TableCell className="text-muted-foreground tabular-nums">
                                            {consent.lastTokenAt === null ? "—" : formatTimestamp(consent.lastTokenAt)}
                                        </TableCell>
                                        <TableCell>
                                            <Button
                                                data-testid={`connected-app-disconnect-${consent.id}`}
                                                onClick={() => {
                                                    setDisconnecting(consent);
                                                }}
                                                size="xs"
                                                type="button"
                                                variant="ghost"
                                            >
                                                {t("Disconnect")}
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {consents !== undefined && (
                <AuthPager
                    count={consents.length}
                    offset={offset}
                    onOffsetChange={setOffset}
                    pageSize={PAGE_SIZE}
                    prefix="connected-apps"
                    total={consentsQuery.data?.total}
                />
            )}

            {disconnecting !== undefined && (
                <ConfirmDialog
                    action={async () => client.revokeAuthOAuthConsent({ consentId: disconnecting.id })}
                    message={t("Its refresh tokens stop working at once. An access token it already holds may work until it expires.")}
                    onClose={() => {
                        setDisconnecting(undefined);
                    }}
                    onDone={() => {
                        consentsQuery.refetch();
                    }}
                    submitLabel={t("Disconnect")}
                    testId="connected-app-confirm"
                    title={t("Disconnect {app} from {person}?", {
                        app: disconnecting.clientName ?? disconnecting.clientId,
                        person: disconnecting.userEmail ?? disconnecting.userId ?? "—",
                    })}
                />
            )}
        </div>
    );
};

export default ConnectedAppsPanel;
