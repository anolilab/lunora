import type { ReactElement } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../components/ui/select";
import { useClientQuery } from "../../hooks/use-admin-query";
import useStudioClient from "../../hooks/use-studio-client";
import { useT } from "../../i18n/i18n-context";

interface SchedulerInstancePickerProps {
    readonly onChange: (instance: string | undefined) => void;
    /** The picked instance; `undefined` is the primary one. */
    readonly value: string | undefined;
}

/**
 * Picks the scheduler instance the Schedule tab shows. An app that sets
 * `.scheduler({ instanceName })` keeps each shard's jobs in an instance of its own, and the
 * worker answers for one at a time, because reading them all would wake every tenant's.
 * Renders nothing for an app with a single instance, or a worker without the list route.
 */
const SchedulerInstancePicker = ({ onChange, value }: SchedulerInstancePickerProps): ReactElement | null => {
    const client = useStudioClient();
    const t = useT();
    const { data: instances = [] } = useClientQuery(["lunora-scheduler-instances"], async () => client.listSchedulerInstances());
    const [primary] = instances;

    if (primary === undefined || instances.length === 1) {
        return null;
    }

    return (
        <Select
            onValueChange={(next) => {
                onChange(next === null || next === primary ? undefined : next);
            }}
            value={value ?? primary}
        >
            <SelectTrigger aria-label={t("Scheduler instance")} className="w-56" data-testid="scheduler-instance">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                {instances.map((name) => (
                    <SelectItem key={name} value={name}>
                        {name}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
};

export default SchedulerInstancePicker;
