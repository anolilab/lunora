import { spawn } from "node:child_process";
import { once } from "node:events";

/** A live process other than the test's own, as a dev-server record would name another server. */
interface OtherProcess {
    pid: number;
    /** The `startedAt` a record naming {@link OtherProcess.pid} must carry to read as live. */
    startedAt: string;
    stop: () => void;
}

/**
 * Start an idle process to stand in for another dev server. The runner's parent will not do: a record must carry its
 * process's start time, and the parent's is not known here.
 */
const startOtherProcess = async (): Promise<OtherProcess> => {
    const startedAt = new Date().toISOString();
    const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });

    await once(child, "spawn");

    if (child.pid === undefined) {
        throw new Error("the stand-in process did not start");
    }

    return {
        pid: child.pid,
        startedAt,
        stop: () => {
            child.kill("SIGKILL");
        },
    };
};

export type { OtherProcess };
export { startOtherProcess };
