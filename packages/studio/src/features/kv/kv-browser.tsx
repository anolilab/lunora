import type { KvNamespaceSummary } from "@lunora/client";
import type { LunoraAdminClient } from "@lunora/client/admin";
import type { ReactElement } from "react";

import { Card, CardContent } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { Icon } from "../../components/ui/icon";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";
import useSelectableList from "../../hooks/use-selectable-list";
import { useT } from "../../i18n/i18n-context";
import KvKeyList from "./kv-key-list";

/** Registered namespaces, from the admin-gated endpoint; needs a worker built with `kvIntrospector` and `adminToken`. */
const listNamespaces = (client: LunoraAdminClient): Promise<KvNamespaceSummary[]> => client.listKvNamespaces();

const bindingOf = (namespace: KvNamespaceSummary): string => namespace.binding;

/**
 * Read-write **KV namespace browser**. Lists every Workers KV namespace the
 * worker is built with via `kvIntrospector` and owns the selection; the selected
 * namespace's keys and value editor live in `KvKeyList` / `KvValueEditor`, each
 * keyed on its identity so a selection change remounts (and resets) it.
 */
const KvBrowser = (): ReactElement => {
    const t = useT();
    const { error: nsError, items: namespaces, selected: selectedNs, setSelected: setSelectedNs } = useSelectableList(listNamespaces, bindingOf);

    const onSelectNs = (event: React.MouseEvent<HTMLTableRowElement>): void => {
        setSelectedNs(event.currentTarget.dataset.ns ?? null);
    };

    return (
        <div className="flex flex-col gap-4" data-testid="lunora-kv-browser">
            {nsError !== null && (
                <p className="text-sm text-destructive" data-testid="kv-ns-error" role="alert">
                    {nsError}
                </p>
            )}

            {namespaces !== null && namespaces.length === 0 && (
                <EmptyState
                    description={t("Add a kv_namespaces binding to wrangler.jsonc — it appears here automatically, no wiring needed.")}
                    icon={<Icon d="M5 5h14v4H5V5Zm0 5h14v4H5v-4Zm0 5h14v4H5v-4Z" />}
                    testId="kv-empty"
                    title={t("No KV namespaces.")}
                />
            )}

            {namespaces !== null && namespaces.length > 0 && (
                <Card className="overflow-hidden py-0">
                    <CardContent className="px-0">
                        <Table data-testid="kv-namespace-table">
                            <TableHeader>
                                <TableRow>
                                    <TableHead>{t("Namespace")}</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {namespaces.map((ns) => (
                                    <TableRow
                                        className={ns.binding === selectedNs ? "border-l-2 border-l-royal-amethyst bg-muted/50" : "cursor-pointer"}
                                        data-ns={ns.binding}
                                        data-testid={`kv-ns-row-${ns.binding}`}
                                        key={ns.binding}
                                        onClick={onSelectNs}
                                    >
                                        <TableCell className="font-mono text-xs">{ns.binding}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </CardContent>
                </Card>
            )}

            {selectedNs !== null && <KvKeyList key={selectedNs} namespace={selectedNs} />}
        </div>
    );
};

export default KvBrowser;
