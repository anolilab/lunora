import type { AuthCapabilities, AuthSession } from "@lunora/client";
import type { ReactElement, ReactNode } from "react";
import { useEffect, useState } from "react";

import { Button } from "../../components/ui/button";
import { Card, CardContent } from "../../components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import useStudioClient from "../../hooks/use-studio-client";
import { useT } from "../../i18n/i18n-context";
import { errorMessage, fireAndForget, formatCell, formatTimestamp } from "../../lib/internal";

/** Run a mutation through the drawer's shared busy/error model, then bump the version so every related panel refetches. */
type RunAction = (action: () => Promise<void>) => void;

interface RelatedPanelProps {
    readonly busy: boolean;
    /** A shared action runner: sets busy + surfaces errors + refetches related panels on success. */
    readonly runAction: RunAction;
    readonly userId: string;
    /** Bumped after any drawer mutation; panels refetch when it changes. */
    readonly version: number;
}

/** Section heading shared by the related panels. */
const SectionHeading = ({ children }: { readonly children: string }): ReactElement => (
    <h3 className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">{children}</h3>
);

/** The bordered card and table shell the security rows share. Rows are passed as children. */
const SecurityTable = ({
    children,
    columns,
    testId,
}: {
    readonly children: ReactNode;
    readonly columns: ReadonlyArray<string>;
    readonly testId: string;
}): ReactElement => {
    const t = useT();

    return (
        <Card className="overflow-hidden py-0">
            <CardContent className="px-0">
                <Table data-testid={testId}>
                    <TableHeader>
                        <TableRow>
                            {columns.map((column) => (
                                <TableHead key={column}>{column}</TableHead>
                            ))}
                            <TableHead aria-label={t("Actions")} />
                        </TableRow>
                    </TableHeader>
                    <TableBody>{children}</TableBody>
                </Table>
            </CardContent>
        </Card>
    );
};

/**
 * The user's live sessions, with a per-row revoke. Revoke goes through the
 * shared `runAction` so the list (and the rest of the drawer) refetch on success.
 */
export const UserSessionsPanel = ({ busy, runAction, userId, version }: RelatedPanelProps): ReactElement => {
    const client = useStudioClient();
    const t = useT();

    // Results are tagged with the user they were loaded for, so a response from a
    // previously selected user can never render under the current one.
    const [result, setResult] = useState<null | { error: null | string; rows: AuthSession[] | null; userId: string }>(null);

    useEffect(() => {
        // A superseded request (another user, a newer version) must not write its result over the current one.
        const request = { live: true };

        fireAndForget(
            (async (): Promise<void> => {
                // A retry starts without the last error; loaded rows stay until the new ones are here.
                setResult((previous) => (previous !== null && previous.error !== null ? null : previous));

                try {
                    const page = await client.listAuthSessions({ limit: 50, userId });

                    if (request.live) {
                        setResult({ error: null, rows: page.rows, userId });
                    }
                } catch (error_) {
                    if (request.live) {
                        setResult({ error: errorMessage(error_), rows: null, userId });
                    }
                }
            })(),
        );

        return () => {
            request.live = false;
        };
    }, [client, userId, version]);

    const current = result?.userId === userId ? result : null;
    const sessions = current?.rows ?? null;
    const error = current?.error ?? null;

    const onRevoke = (sessionId: string): void => {
        runAction(() => client.revokeAuthSession({ sessionId }));
    };

    return (
        <div className="flex flex-col gap-2" data-testid="ud-sessions">
            <SectionHeading>{t("Sessions")}</SectionHeading>

            {error !== null && (
                <p className="text-sm text-destructive" data-testid="ud-sessions-error" role="alert">
                    {error}
                </p>
            )}

            {sessions !== null && sessions.length === 0 && (
                <p className="text-sm text-muted-foreground" data-testid="ud-sessions-empty">
                    {t("No active sessions.")}
                </p>
            )}

            {sessions !== null && sessions.length > 0 && (
                <Card className="overflow-hidden py-0">
                    <CardContent className="px-0">
                        <Table data-testid="ud-sessions-table">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>{t("expires")}</TableHead>
                                    <TableHead>{t("ip")}</TableHead>
                                    <TableHead>{t("user agent")}</TableHead>
                                    <TableHead aria-label={t("Actions")} />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {sessions.map((session) => (
                                    <TableRow data-testid={`ud-session-${session.id}`} key={session.id}>
                                        <TableCell className="text-muted-foreground tabular-nums">{formatTimestamp(session.expiresAt)}</TableCell>
                                        <TableCell>{session.ipAddress ?? ""}</TableCell>
                                        <TableCell className="max-w-40 truncate">{session.userAgent ?? ""}</TableCell>
                                        <TableCell>
                                            <Button
                                                data-testid={`ud-revoke-${session.id}`}
                                                disabled={busy}
                                                onClick={() => {
                                                    onRevoke(session.id);
                                                }}
                                                size="xs"
                                                type="button"
                                                variant="ghost"
                                            >
                                                {t("Revoke")}
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}
        </div>
    );
};

/** The user's linked accounts (credential / OAuth providers), each unlinkable. Gated on `capabilities.accounts`. */
export const UserAccountsPanel = ({ busy, runAction, userId, version }: RelatedPanelProps): ReactElement => {
    const client = useStudioClient();
    const t = useT();

    // Results are tagged with the user they were loaded for, so a response from a
    // previously selected user can never render under the current one.
    const [result, setResult] = useState<null | { error: null | string; rows: Record<string, unknown>[] | null; userId: string }>(null);

    useEffect(() => {
        // A superseded request (another user, a newer version) must not write its result over the current one.
        const request = { live: true };

        fireAndForget(
            (async (): Promise<void> => {
                // A retry starts without the last error; loaded rows stay until the new ones are here.
                setResult((previous) => (previous !== null && previous.error !== null ? null : previous));

                try {
                    const rows = await client.listAuthAccounts({ userId });

                    if (request.live) {
                        setResult({ error: null, rows, userId });
                    }
                } catch (error_) {
                    if (request.live) {
                        setResult({ error: errorMessage(error_), rows: null, userId });
                    }
                }
            })(),
        );

        return () => {
            request.live = false;
        };
    }, [client, userId, version]);

    const current = result?.userId === userId ? result : null;
    const accounts = current?.rows ?? null;
    const error = current?.error ?? null;

    const onUnlink = (accountId: string): void => {
        runAction(() => client.unlinkAuthAccount({ accountId, userId }));
    };

    return (
        <div className="flex flex-col gap-2" data-testid="ud-accounts">
            <SectionHeading>{t("Linked accounts")}</SectionHeading>

            {error !== null && (
                <p className="text-sm text-destructive" role="alert">
                    {error}
                </p>
            )}

            {accounts !== null && accounts.length === 0 && <p className="text-sm text-muted-foreground">{t("No linked accounts.")}</p>}

            {accounts !== null && accounts.length > 0 && (
                <Card className="overflow-hidden py-0">
                    <CardContent className="px-0">
                        <Table data-testid="ud-accounts-table">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>{t("provider")}</TableHead>
                                    <TableHead>{t("created")}</TableHead>
                                    <TableHead aria-label={t("Actions")} />
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {accounts.map((account) => {
                                    const id = formatCell(account["id"]);

                                    return (
                                        <TableRow data-testid={`ud-account-${id}`} key={id}>
                                            <TableCell>{formatCell(account["providerId"])}</TableCell>
                                            <TableCell className="text-muted-foreground tabular-nums">
                                                {formatTimestamp(account["createdAt"] as number)}
                                            </TableCell>
                                            <TableCell>
                                                <Button
                                                    data-testid={`ud-unlink-${id}`}
                                                    disabled={busy}
                                                    onClick={() => {
                                                        onUnlink(id);
                                                    }}
                                                    size="xs"
                                                    type="button"
                                                    variant="ghost"
                                                >
                                                    {t("Unlink")}
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}
        </div>
    );
};

/** Security factors: 2FA status/disable and registered passkeys, each gated on its plugin capability. */
export const UserSecurityPanel = ({
    busy,
    capabilities,
    runAction,
    userId,
    version,
}: RelatedPanelProps & { readonly capabilities: AuthCapabilities }): ReactElement => {
    const client = useStudioClient();
    const t = useT();

    const [passkeysFailedFor, setPasskeysFailedFor] = useState<null | string>(null);
    const [passkeysReload, setPasskeysReload] = useState(0);
    const [passkeys, setPasskeys] = useState<null | { rows: Record<string, unknown>[]; userId: string }>(null);
    // Rows and failures are tagged with the user they were loaded for, so a response
    // from a previously selected user can never render under the current one.
    const [apiKeys, setApiKeys] = useState<null | { rows: Record<string, unknown>[]; userId: string }>(null);
    const [apiKeysFailedFor, setApiKeysFailedFor] = useState<null | string>(null);
    const [apiKeysReload, setApiKeysReload] = useState(0);

    useEffect(() => {
        if (!capabilities.apiKey) {
            return undefined;
        }

        // A superseded request (another user, a newer version, a retry) must not write
        // its result over the current one.
        const request = { live: true };

        fireAndForget(
            (async (): Promise<void> => {
                try {
                    const rows = await client.listAuthApiKeys({ userId });

                    if (request.live) {
                        setApiKeys({ rows, userId });
                        setApiKeysFailedFor(null);
                    }
                } catch {
                    if (request.live) {
                        setApiKeysFailedFor(userId);
                    }
                }
            })(),
        );

        return () => {
            request.live = false;
        };
    }, [apiKeysReload, capabilities.apiKey, client, userId, version]);

    const keyRows = apiKeys?.userId === userId ? apiKeys.rows : null;
    const apiKeysLoadFailed = apiKeysFailedFor === userId;

    useEffect(() => {
        if (!capabilities.passkey) {
            return undefined;
        }

        const request = { live: true };

        fireAndForget(
            (async (): Promise<void> => {
                try {
                    const rows = await client.listAuthPasskeys({ userId });

                    if (request.live) {
                        setPasskeys({ rows, userId });
                        setPasskeysFailedFor(null);
                    }
                } catch {
                    if (request.live) {
                        setPasskeysFailedFor(userId);
                    }
                }
            })(),
        );

        return () => {
            request.live = false;
        };
    }, [capabilities.passkey, client, passkeysReload, userId, version]);

    const passkeyRows = passkeys?.userId === userId ? passkeys.rows : null;
    const passkeysLoadFailed = passkeysFailedFor === userId;

    const onDisable2fa = (): void => {
        runAction(() => client.disableAuthTwoFactor({ userId }));
    };

    const onDeletePasskey = (passkeyId: string): void => {
        runAction(() => client.deleteAuthPasskey({ passkeyId }));
    };

    const onRevokeApiKey = (apiKeyId: string): void => {
        runAction(() => client.deleteAuthApiKey({ apiKeyId }));
    };

    return (
        <div className="flex flex-col gap-2" data-testid="ud-security">
            <SectionHeading>{t("Security")}</SectionHeading>

            {capabilities.twoFactor && (
                <Button data-testid="ud-disable-2fa" disabled={busy} onClick={onDisable2fa} size="sm" type="button" variant="outline">
                    {t("Disable two-factor")}
                </Button>
            )}

            {capabilities.passkey && passkeysLoadFailed && (
                <div className="flex items-center gap-2">
                    <p className="text-sm text-muted-foreground">{t("Could not load passkeys.")}</p>
                    <Button
                        data-testid="ud-passkeys-retry"
                        disabled={busy}
                        onClick={() => {
                            setPasskeysReload((count) => count + 1);
                        }}
                        size="xs"
                        type="button"
                        variant="outline"
                    >
                        {t("Retry")}
                    </Button>
                </div>
            )}

            {capabilities.passkey && passkeyRows !== null && passkeyRows.length === 0 && <p className="text-sm text-muted-foreground">{t("No passkeys.")}</p>}

            {capabilities.passkey && passkeyRows !== null && passkeyRows.length > 0 && (
                <SecurityTable columns={[t("name"), t("created")]} testId="ud-passkeys-table">
                    {passkeyRows.map((passkey) => {
                        const id = formatCell(passkey["id"]);

                        return (
                            <TableRow data-testid={`ud-passkey-${id}`} key={id}>
                                <TableCell>{formatCell(passkey["name"]) || id}</TableCell>
                                <TableCell className="text-muted-foreground tabular-nums">{formatTimestamp(passkey["createdAt"] as number)}</TableCell>
                                <TableCell>
                                    <Button
                                        data-testid={`ud-delete-passkey-${id}`}
                                        disabled={busy}
                                        onClick={() => {
                                            onDeletePasskey(id);
                                        }}
                                        size="xs"
                                        type="button"
                                        variant="ghost"
                                    >
                                        {t("Delete")}
                                    </Button>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </SecurityTable>
            )}

            {capabilities.apiKey && apiKeysLoadFailed && (
                <div className="flex items-center gap-2">
                    <p className="text-sm text-muted-foreground">{t("Could not load API keys.")}</p>
                    <Button
                        data-testid="ud-api-keys-retry"
                        disabled={busy}
                        onClick={() => {
                            setApiKeysReload((count) => count + 1);
                        }}
                        size="xs"
                        type="button"
                        variant="outline"
                    >
                        {t("Retry")}
                    </Button>
                </div>
            )}

            {capabilities.apiKey && keyRows !== null && keyRows.length === 0 && <p className="text-sm text-muted-foreground">{t("No API keys.")}</p>}

            {capabilities.apiKey && keyRows !== null && keyRows.length > 0 && (
                <SecurityTable columns={[t("name"), t("Key"), t("created"), t("Expires")]} testId="ud-api-keys-table">
                    {keyRows.map((apiKey) => {
                        const id = formatCell(apiKey["id"]);

                        return (
                            <TableRow data-testid={`ud-api-key-${id}`} key={id}>
                                <TableCell>{formatCell(apiKey["name"]) || id}</TableCell>
                                <TableCell className="font-mono text-muted-foreground">{formatCell(apiKey["start"]) || "—"}</TableCell>
                                <TableCell className="text-muted-foreground tabular-nums">{formatTimestamp(apiKey["createdAt"] as number)}</TableCell>
                                <TableCell className="text-muted-foreground tabular-nums">
                                    {formatTimestamp(apiKey["expiresAt"] as number | null, t("Never"))}
                                </TableCell>
                                <TableCell>
                                    <Button
                                        data-testid={`ud-revoke-api-key-${id}`}
                                        disabled={busy}
                                        onClick={() => {
                                            onRevokeApiKey(id);
                                        }}
                                        size="xs"
                                        type="button"
                                        variant="ghost"
                                    >
                                        {t("Revoke")}
                                    </Button>
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </SecurityTable>
            )}
        </div>
    );
};

export type { RelatedPanelProps, RunAction };
