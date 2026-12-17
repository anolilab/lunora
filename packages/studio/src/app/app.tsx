import { LunoraAdminClient } from "@lunora/client/admin";
import { LunoraProvider } from "@lunora/react";
import { QueryClient } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";

import { ErrorBoundary } from "../components/error-boundary";
import type { StudioRemoteData } from "../components/remote-data-banner";
import { OverlayThemeClassContext, ThemeProvider, useTheme } from "../components/theme-provider";
import { TooltipProvider } from "../components/ui/tooltip";
import { createStudioI18n, useT } from "../i18n/i18n-context";
import { StudioI18nProvider } from "../i18n/i18n-provider";
import type { Connection, StudioConnection } from "../lib/connections";
import { withOperationRecording } from "../lib/recording-client";
import { ShardScopeContext } from "../lib/shard-history";
import { warnIfStylesheetMissing } from "../lib/stylesheet-check";
import STUDIO_ROOT_CLASS from "../lib/theme-constants";
import { cn } from "../lib/utils";
import { createAdminWsTokenProvider } from "../lib/ws-token-provider";
import type { StudioChrome, StudioProps } from "./studio";
import { Studio } from "./studio";
import type { ConnectionControls } from "./use-connections";
import { useConnections } from "./use-connections";

interface StudioAppProps {
    /**
     * Admin bearer token of the deployment this page belongs to, as a dev host injects it.
     * It becomes a connection named after its URL's host, held in memory and never written to
     * the browser's storage. When omitted the app asks the operator for a connection.
     */
    readonly adminToken?: string;

    /**
     * URL path prefix the studio is mounted under (router `basepath`). Defaults
     * to `/`. The `@lunora/vite` dev route sets `/__lunora`. Forwarded to the
     * composed {@link Studio}.
     */
    readonly basePath?: string;

    /**
     * Base URL of the Lunora worker the studio talks to. Defaults to the
     * current origin, which is correct when the studio is served from the
     * same worker (the `@lunora/vite` dev route) or proxied to it.
     */
    readonly baseUrl?: string;

    /**
     * Inject a pre-built client instead of constructing one from `baseUrl` +
     * the admin token. Used by the dev mock harness (and embeddings that own
     * the client) so the chrome renders against a supplied client; when set,
     * `baseUrl`/`adminToken` are ignored and this client is never closed here.
     */
    readonly client?: LunoraAdminClient;

    /**
     * A fixed list of deployments, for a host that authorizes the requests itself: a proxy that
     * checks who is calling and adds the admin token on the server, so the page holds none.
     * The operator can switch between them, and cannot add or forget one. When set,
     * `adminToken` and `baseUrl` are ignored, and so are connections saved on this device.
     */
    readonly connections?: ReadonlyArray<StudioConnection>;

    /** UI language for the studio's own strings. Defaults to `en`. */
    readonly locale?: string;

    /**
     * The `lunora dev --remote-data <env>` session the studio's rows come from. Set, every page shows a banner naming
     * the environment and whether mutations write to it. The dev hosts inject it; absent means local rows. It describes
     * the page's own deployment, so the banner hides while the operator is switched to another connection, and is
     * ignored with `connections`, which names no deployment as the page's own.
     */
    readonly remoteData?: StudioRemoteData;

    /**
     * Whether the project's Lunora agent skills ("rules") are installed. When
     * explicitly `false`, the studio shows a one-line banner pointing at
     * `lunora rules install`. The loopback dev hosts inject this; a static deploy
     * leaves it unset (no banner).
     */
    readonly rulesInstalled?: boolean;

    /** Forwarded to the composed {@link Studio} (functions, initialShardKey, scheduled overrides). */
    readonly studio?: Omit<StudioProps, "children" | "chrome" | "i18n" | "locale">;
}

interface StudioAppBodyProps {
    readonly basePath?: string;
    readonly chrome: StudioChrome;
    readonly studio?: StudioAppProps["studio"];
}

/**
 * The composed studio plus its error boundary. Kept separate from {@link
 * StudioApp} because its `useT` (for the error-boundary label) must read the
 * `StudioI18nProvider` the app renders above it. The composed `<Studio>`
 * inherits that same provider, so it isn't handed an instance here.
 */
const StudioAppBody = ({ basePath, chrome, studio }: StudioAppBodyProps): ReactElement => {
    const t = useT();

    return (
        <ErrorBoundary fallbackTitle={t("Studio failed")} label={t("Studio")} retryLabel={t("Try again")}>
            {/* eslint-disable-next-line react/jsx-props-no-spreading -- forwarding a closed, typed prop set: the hand-written list this replaces dropped `scheduledCron`, so a host that supplied a cron loader silently got the default fetch. `basePath` follows the spread because the app-level prop is the one that wins. */}
            <Studio {...studio} basePath={basePath} chrome={chrome} />
        </ErrorBoundary>
    );
};

/** Kept out of the first load: a page that supplies its own connection never shows it. */
const StudioLogin = lazy(() => import("./studio-login"));

interface StudioShellProps {
    readonly basePath?: string;
    readonly client: LunoraAdminClient;
    /** Absent for an injected client: its owner decides what it talks to. */
    readonly connections?: ConnectionControls;
    readonly i18n: ReturnType<typeof createStudioI18n>;
    readonly queryClient?: QueryClient;
    readonly remoteData?: StudioRemoteData;
    readonly rulesInstalled?: boolean;
    readonly studio?: StudioAppProps["studio"];
}

/**
 * The studio's scoped root. Reads the resolved theme from {@link ThemeProvider}
 * and applies the `.dark` class to its OWN container (not `document.documentElement`),
 * so the studio can be embedded inside a host app without recoloring the host.
 * Builds the app-owned {@link StudioChrome} (connection switcher, rules banner)
 * handed to the composed `<Studio>`.
 */
const StudioShell = ({ basePath, client, connections, i18n, queryClient, remoteData, rulesInstalled, studio }: StudioShellProps): ReactElement => {
    // The resolved light/dark is applied to this scoped root (not `<html>`).
    // The theme control itself (<ThemeToggle/>) reads the preference from the
    // provider directly, so chrome no longer carries theme state.
    const { resolvedTheme } = useTheme();

    const themeClass = resolvedTheme === "dark" ? "dark" : undefined;

    const chrome = { connections, remoteData, rulesInstalled };

    return (
        <div
            className={cn(STUDIO_ROOT_CLASS, themeClass, "flex h-dvh flex-col overflow-hidden bg-sidebar text-sm text-foreground")}
            data-testid="lunora-studio-app"
        >
            <LunoraProvider client={client} queryClient={queryClient}>
                <StudioI18nProvider i18n={i18n}>
                    <TooltipProvider>
                        <OverlayThemeClassContext value={themeClass}>
                            <StudioAppBody basePath={basePath} chrome={chrome} studio={studio} />
                        </OverlayThemeClassContext>
                    </TooltipProvider>
                </StudioI18nProvider>
            </LunoraProvider>
        </div>
    );
};

interface ConnectedStudioProps extends Omit<StudioShellProps, "client" | "connections" | "queryClient"> {
    readonly connection: Connection;
    readonly connections: ConnectionControls;
}

const clientKeys = new WeakMap<object, number>();
let lastClientKey = 0;

/** A React key per injected client: another client is another call log, and an error kept from the old one would point into the new. */
const clientKeyOf = (client: object): number => {
    let key = clientKeys.get(client);

    if (key === undefined) {
        lastClientKey += 1;
        key = lastClientKey;
        clientKeys.set(client, key);
    }

    return key;
};

/**
 * The studio against one connection. Mounted with the connection as its `key`, so a switch
 * unmounts everything that belongs to the deployment being left: panels and their state, the
 * client with its sockets and timers, and the query cache.
 */
const ConnectedStudio = ({ basePath, connection, connections, i18n, remoteData, rulesInstalled, studio }: ConnectedStudioProps): ReactElement => {
    const { token, url } = connection;

    // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- identity is behaviour: this is the LunoraClient — a fresh one per render opens a new WebSocket
    const client = useMemo(() => {
        // The admin token authorizes the WS upgrade too, but never rides the URL
        // itself: the client's `wsTicket` is a provider that mints a short-lived
        // HMAC-signed sub-token from the worker (master token in the
        // Authorization HEADER) fresh on every (re)connect, so only the ephemeral
        // token appears in `?token=`. Against a worker without the mint endpoint
        // (404s) the provider fails the connection instead; the master token is
        // never sent as a WS credential. A 4001 token-expired drop invalidates the
        // provider's cache so the reconnect re-mints even when the cached token
        // still looks fresh.
        const provider = createAdminWsTokenProvider({ adminToken: token, baseUrl: url });
        const created = new LunoraAdminClient({ url, wsTicket: provider.getToken });

        if (token !== undefined) {
            created.setAuthToken(token, "studio-admin");
        }

        created.onTokenExpired(provider.invalidate);

        // The single seam every admin RPC crosses. Wrapping here is what makes the
        // operation console's coverage true by construction rather than by every
        // call site remembering to opt in — see `lib/recording-client.ts`.
        return withOperationRecording(created);
    }, [token, url]);

    // Its own cache, never one inherited from an embedding page: that one would outlive the
    // switch with the previous deployment's rows in it. The defaults are `LunoraProvider`'s.
    const [queryClient] = useState(
        () =>
            new QueryClient({
                defaultOptions: { mutations: { retry: 0 }, queries: { gcTime: 5 * 60_000, retry: 0, staleTime: Number.POSITIVE_INFINITY } },
            }),
    );

    useEffect(
        () => (): void => {
            client.close();
            queryClient.clear();
        },
        [client, queryClient],
    );

    return (
        <ShardScopeContext value={connection.id}>
            <StudioShell
                basePath={basePath}
                client={client}
                connections={connections}
                i18n={i18n}
                queryClient={queryClient}
                // The session is the dev host's own worker; a deployment the operator added is not mirrored, and a fixed list
                // gives no way to tell which of its entries the session belongs to.
                remoteData={connection.source === "host" && !connections.fixed ? remoteData : undefined}
                rulesInstalled={rulesInstalled}
                studio={studio}
            />
        </ShardScopeContext>
    );
};

/**
 * A fully self-contained studio page: it constructs a {@link LunoraAdminClient}
 * pointed at the active connection's worker, wires it through a `<LunoraProvider>`,
 * manages the connections + theme, and renders the composed {@link Studio} — handing it
 * the {@link StudioChrome} (connection switcher, rules banner) so those affordances
 * render inside the sidebar shell.
 *
 * Mount this directly (the standalone app and the `@lunora/vite` dev route both
 * do) when you want the batteries-included page rather than composing panels
 * yourself. For embedding into an existing admin UI, use the individual panels
 * or `<Studio>` under your own provider instead.
 */
const StudioApp = ({
    adminToken,
    basePath,
    baseUrl,
    client: injectedClient,
    connections: hostConnections,
    remoteData,
    rulesInstalled,
    studio,
    locale,
}: StudioAppProps = {}): ReactElement => {
    useEffect(
        () =>
            // Not gated on development: a production build inlines NODE_ENV and drops the branch, so a dev-only check would
            // never reach an installed host. A test run has no stylesheet, so it is the one environment skipped.
            process.env.NODE_ENV === "test" ? undefined : warnIfStylesheetMissing(),
        [],
    );

    const connections = useConnections({ adminToken, basePath, baseUrl, connections: hostConnections });

    // An injected client is still wrapped for recording: an embedded studio's admin calls belong on the tape too.
    // react-doctor-disable-next-line react-doctor/react-compiler-no-manual-memoization -- identity is behaviour: the wrapper is the client every panel's subscription depends on
    const suppliedClient = useMemo(() => (injectedClient === undefined ? undefined : withOperationRecording(injectedClient)), [injectedClient]);

    // A studio-scoped Lingui instance (never the global singleton). This app
    // is the sole provider owner — the composed `<Studio>` resolves its strings
    // from it, so `<Studio>` isn't handed an instance.
    const i18n = createStudioI18n(locale);

    let page: ReactElement;

    if (suppliedClient !== undefined) {
        // The caller owns this client, its credentials and its lifetime (the documented contract), so there
        // is nothing to gate on, switch or close here.
        page = (
            <StudioShell
                basePath={basePath}
                client={suppliedClient}
                i18n={i18n}
                key={clientKeyOf(suppliedClient)}
                remoteData={remoteData}
                rulesInstalled={rulesInstalled}
                studio={studio}
            />
        );
    } else if (connections.active === undefined) {
        // Every studio page sits behind a connection; without one there is only the gate.
        page = (
            <Suspense fallback={null}>
                <StudioLogin controls={connections} i18n={i18n} />
            </Suspense>
        );
    } else {
        page = (
            <ConnectedStudio
                basePath={basePath}
                connection={connections.active}
                connections={connections}
                i18n={i18n}
                key={connections.active.id}
                remoteData={remoteData}
                rulesInstalled={rulesInstalled}
                studio={studio}
            />
        );
    }

    // Theme lives in a provider so the resolved class can be applied to the
    // studio's own scoped root (see StudioShell) rather than `<html>`.
    return <ThemeProvider>{page}</ThemeProvider>;
};

export { StudioApp };
export type { StudioAppProps };
