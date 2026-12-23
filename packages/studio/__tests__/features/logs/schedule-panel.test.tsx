import type { CronJobInfo, ScheduleRecord } from "@lunora/client";
import { LunoraProvider } from "@lunora/react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it } from "vitest";

import { SchedulePanel } from "../../../src/features/logs/schedule-panel";
import type { MockClientHooks } from "../../mock-client";
import { createMockClient } from "../../mock-client";

const RECORDS: ScheduleRecord[] = [{ args: {}, enqueuedAt: 1, functionPath: "email:send", id: "b", scheduledFor: 2000 }];
const CRONS: CronJobInfo[] = [{ args: {}, cron: "0 9 * * *", functionPath: "report:daily", name: "daily digest" }];

const loadRecords = async (): Promise<ScheduleRecord[]> => RECORDS;
const loadCrons = async (): Promise<CronJobInfo[]> => CRONS;

const withProvider = (mock: MockClientHooks, children: ReactNode): ReactElement => <LunoraProvider client={mock.asClient}>{children}</LunoraProvider>;

describe("schedulePanel", () => {
    it("defaults to the scheduled-jobs view", async () => {
        expect.assertions(1);

        render(withProvider(createMockClient(), <SchedulePanel scheduledLoad={loadRecords} />));

        await screen.findByTestId("sj-table");

        expect(screen.queryByTestId("lunora-cron-triggers")).toBeNull();
    });

    it("switches to the cron-triggers view on toggle", async () => {
        expect.assertions(1);

        render(withProvider(createMockClient(), <SchedulePanel loadCronJobs={loadCrons} scheduledLoad={loadRecords} />));

        await screen.findByTestId("sj-table");

        fireEvent.click(screen.getByTestId("schedule-view-cron"));

        const table = await screen.findByTestId("cron-table");

        expect(table).toBeDefined();
    });

    it("opens the Pools view on the host's shard", async () => {
        expect.assertions(1);

        render(withProvider(createMockClient(), <SchedulePanel initialShardKey="tenant-a" scheduledLoad={loadRecords} />));

        await screen.findByTestId("sj-table");

        fireEvent.click(screen.getByTestId("schedule-view-pools"));

        const input = await screen.findByTestId("lag-shard-input");

        expect((input as HTMLInputElement).value).toBe("tenant-a");
    });

    it("shows the jobs of the scheduler instance the operator picks", async () => {
        expect.assertions(4);

        const mock = createMockClient({ listSchedulerInstances: () => ["default", "tenant-a"] });

        render(withProvider(mock, <SchedulePanel />));

        const picker = await screen.findByTestId("scheduler-instance");

        expect(mock.listScheduledJobs).toHaveBeenLastCalledWith({ instance: undefined });

        fireEvent.click(picker);

        const option = await screen.findByRole("option", { name: "tenant-a" });

        // A base-ui item commits a mouse selection only after a pointer-down on it.
        fireEvent.pointerDown(option);
        fireEvent.click(option);

        await waitFor(() => {
            expect(mock.listScheduledJobs).toHaveBeenLastCalledWith({ instance: "tenant-a" });
        });

        fireEvent.click(screen.getByTestId("schedule-view-dead"));

        await waitFor(() => {
            expect(mock.listDeadJobs).toHaveBeenLastCalledWith({ instance: "tenant-a" });
        });

        // Cron leases and history stay on the primary instance, so there is nothing to pick there.
        fireEvent.click(screen.getByTestId("schedule-view-cron"));

        expect(screen.queryByTestId("scheduler-instance")).toBeNull();
    });

    it("shows no instance picker for an app with a single scheduler", async () => {
        expect.assertions(1);

        render(withProvider(createMockClient({ listSchedulerInstances: () => ["default"] }), <SchedulePanel scheduledLoad={loadRecords} />));

        await screen.findByTestId("sj-table");

        expect(screen.queryByTestId("scheduler-instance")).toBeNull();
    });

    it("opens the Outbox view on the host's shard", async () => {
        expect.assertions(1);

        render(withProvider(createMockClient(), <SchedulePanel initialShardKey="tenant-a" scheduledLoad={loadRecords} />));

        await screen.findByTestId("sj-table");

        fireEvent.click(screen.getByTestId("schedule-view-outbox"));

        const input = await screen.findByTestId("outbox-shard-input");

        expect((input as HTMLInputElement).value).toBe("tenant-a");
    });
});
