/** The `/_lunora/admin/backup/*` routes. Only types are imported from `create-worker`, so there is no runtime cycle. */
import type { WorkerOptions } from "./create-worker";
import { LunoraError } from "./errors";
import { assertMethod } from "./method-guard";
import { previewBackupRetention, runBackupPrune } from "./scheduled-backup";

/** Read-only: what backup retention would delete on its next run. Never deletes anything. */
const BACKUP_RETENTION_PATH = "/_lunora/admin/backup/retention";

/** The one route that deletes a backup, and only when an operator invokes it. */
const BACKUP_PRUNE_PATH = "/_lunora/admin/backup/prune";

/** The worker internals the backup routes reach through injection rather than closure. */
interface BackupAdminRouteDeps {
    /** The worker's own options — `backupStore`, `backupCron`, `backupRetain`, `backupPrefix`. */
    options: WorkerOptions;
    /** Read the request body as JSON under the runtime's shared size limit. */
    readJsonBody: (request: Request) => Promise<Record<string, unknown>>;
    /** Admin-gate + require a configured option, else throw the `*_NOT_CONFIGURED` error. */
    requireAdminOption: <T>(request: Request, value: T | undefined, notConfigured: { code: string; message: string }) => T;
}

/** Build the `/_lunora/admin/backup/*` route map merged into the worker's internal route table. */
const buildBackupAdminRoutes = (deps: BackupAdminRouteDeps): Record<string, (request: Request) => Promise<Response>> => {
    const { options, readJsonBody, requireAdminOption } = deps;

    const requireBackupStore = (request: Request, action: string): void => {
        requireAdminOption(request, options.backupStore, {
            code: "BACKUP_NOT_CONFIGURED",
            message: `backup ${action} requires a \`backupStore\` on the worker`,
        });
    };

    /** What the next prune would delete. Read-only, and admin-gated before the bucket is read. */
    const handleRetention = async (request: Request): Promise<Response> => {
        assertMethod(request, "GET", "Backup-retention");

        requireBackupStore(request, "retention preview");

        return Response.json(await previewBackupRetention(options), { headers: { "cache-control": "no-store" } });
    };

    /**
     * Delete the snapshots named in `confirm`: the only route that removes a backup, never run on a schedule.
     *
     * `confirm` is required as the safety property: without it, a cron fire while the operator reads the prompt
     * would push a snapshot they were shown as kept past the window. Naming a key does not grant deleting it:
     * the server re-runs the selection and ignores anything not eligible.
     */
    const handlePrune = async (request: Request): Promise<Response> => {
        assertMethod(request, "POST", "Backup-prune");

        requireBackupStore(request, "prune");

        const { confirm } = await readJsonBody(request);

        if (!Array.isArray(confirm) || confirm.some((key) => typeof key !== "string")) {
            throw new LunoraError(
                "backup prune requires a `confirm` array of the sidecar keys to remove — read them from `GET /_lunora/admin/backup/retention` and pass back the ones you mean to delete",
                { code: "BAD_REQUEST", status: 400 },
            );
        }

        return Response.json(await runBackupPrune(options, confirm as string[]), { headers: { "cache-control": "no-store" } });
    };

    return { [BACKUP_PRUNE_PATH]: handlePrune, [BACKUP_RETENTION_PATH]: handleRetention };
};

export type { BackupAdminRouteDeps };
export { BACKUP_PRUNE_PATH, BACKUP_RETENTION_PATH, buildBackupAdminRoutes };
