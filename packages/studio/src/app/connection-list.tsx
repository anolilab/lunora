import type { ReactElement } from "react";

import { ConfirmButton } from "../components/confirm-button";
import { useT } from "../i18n/i18n-context";
import type { Connection } from "../lib/connections";
import { urlLabel } from "../lib/connections";
import type { ConnectionControls } from "./use-connections";

/** Every connection as a button that switches to it, with a way to forget the operator's own. */
const ConnectionList = ({ controls }: { readonly controls: ConnectionControls }): ReactElement => {
    const t = useT();
    const { active, forget, list, select } = controls;
    const origin: Record<Connection["source"], string> = {
        host: t("provided by this page"),
        saved: t("saved on this device"),
        tab: t("until you close or reload"),
    };

    return (
        <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto" data-testid="dash-connections">
            {list.map((connection) => (
                <li className="flex items-center gap-2" key={connection.id}>
                    <button
                        aria-current={connection.id === active?.id ? "true" : undefined}
                        className="grid min-w-0 flex-1 rounded-md px-2 py-1.5 text-start leading-tight outline-none transition-colors hover:bg-accent focus-visible:bg-accent aria-[current=true]:bg-accent"
                        data-testid={`dash-connection-item-${connection.name}`}
                        onClick={() => {
                            select(connection);
                        }}
                        title={connection.url}
                        type="button"
                    >
                        <span className="truncate text-[13px] text-foreground">{connection.name}</span>
                        <span className="truncate text-[11px] text-muted-foreground">
                            {urlLabel(connection.url)} · {origin[connection.source]}
                        </span>
                    </button>
                    {connection.source !== "host" && (
                        <ConfirmButton
                            onConfirm={() => {
                                forget(connection);
                            }}
                            testId={`dash-connection-forget-${connection.name}`}
                        >
                            {t("Forget")}
                        </ConfirmButton>
                    )}
                </li>
            ))}
        </ul>
    );
};

export default ConnectionList;
