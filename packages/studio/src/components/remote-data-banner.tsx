import type { ReactElement } from "react";

import { useT } from "../i18n/i18n-context";
import { cn } from "../lib/utils";

/** A `lunora dev --remote-data <env>` session, as the dev host reports it (`window.__LUNORA_REMOTE_DATA__`). */
interface StudioRemoteData {
    readonly environment: string;
    /** Whether mutations write the deployed environment; `false` for a read-only session. */
    readonly writable: boolean;
}

/**
 * Shown across the top of Studio, on every page, while the dev session reads a deployed environment's shard rows, so
 * nobody takes deployed rows for local ones. Not dismissible: it states where the data on screen comes from.
 */
const RemoteDataBanner = ({ remoteData }: { readonly remoteData: StudioRemoteData }): ReactElement => {
    const t = useT();
    const { environment, writable } = remoteData;

    return (
        <div
            className={cn(
                "flex shrink-0 items-center gap-3 border-b px-6 py-2 text-[12px] text-foreground",
                writable ? "border-destructive/30 bg-destructive/10" : "border-info/30 bg-info/10",
            )}
            data-testid="remote-data-banner"
            data-writable={writable}
            role="status"
        >
            <strong>
                {writable ? t("LIVE from {environment}, writes enabled", { environment }) : t("LIVE from {environment}, read-only", { environment })}
            </strong>
            <span className="text-muted-foreground">
                {writable
                    ? t("Shard rows are the deployed environment's, followed by lunora dev --remote-data; mutations write to {environment}.", { environment })
                    : t("Shard rows are the deployed environment's, followed by lunora dev --remote-data; mutations are refused.")}
            </span>
        </div>
    );
};

export type { StudioRemoteData };
export { RemoteDataBanner };
