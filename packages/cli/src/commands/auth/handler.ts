import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { displaySafe } from "../../../../../shared/display-safe";
import { resolveAdminCredential, targetsRemoteWorker } from "../../util/admin-token";
import { adminFetch, resolveAdminBaseUrl } from "../../util/admin-url";
import type { CommandHandler } from "../../util/command";
import { defineHandler } from "../../util/command";
import { EXIT_CODE, exitCodeForStatus } from "../../util/exit-code";
import type { Logger } from "../../util/logger";
import type { OutputFormat } from "../../util/output-format";
import { tuiConfirm } from "../../util/tui-prompts";
import type { FetchLike } from "../run/handler";
import type { AuthOptions } from "./index";
import type { SeedFile, SeedOrganization, SeedUser } from "./seed-file";
import { parseSeedFile } from "./seed-file";

const AUTH_BASE = "/_lunora/admin/auth";
/** The plane's page ceiling; larger pages mean fewer requests, and the loops below page to the end regardless. */
const PAGE = 500;

interface AuthCommandOptions {
    /** Inject a custom confirmer (tests, non-TTY callers). Returns `true` on confirmation. */
    confirm?: (prompt: string) => Promise<boolean>;
    cwd?: string;
    dryRun?: boolean;
    /** The environment passwords are read from; `process.env` unless a test supplies one. */
    environment?: Record<string, string | undefined>;
    fetchImpl?: FetchLike;
    /** The accounts file's path, as typed. */
    file?: string;
    format?: OutputFormat;
    logger: Logger;
    /** Environment variable that holds the password of every user without a `passwordEnv`. */
    passwordEnv?: string;
    prod?: boolean;
    subcommand: string | undefined;
    token?: string;
    url?: string;
    yes?: boolean;
}

interface SeededUser {
    created: boolean;
    email: string;
    id: string;
}

interface SeededOrganization {
    created: boolean;
    membersAdded: number;
    /** The organization existed under this slug with another name, and was given the file's. */
    renamed: boolean;
    rolesChanged: number;
    slug: string;
}

/** What a dry run would send. A user's password is named by its environment variable, never read into the plan. */
interface AuthSeedPlan {
    organizations: { members: { email: string; role: string }[]; name: string; owner: string; slug: string }[];
    users: { email: string; passwordEnv?: string; role?: string }[];
}

interface AuthSeedData {
    failures: string[];
    organizations: SeededOrganization[];
    /** Set by a dry run only. */
    plan?: AuthSeedPlan;
    users: SeededUser[];
}

interface AuthCommandResult {
    code: number;
    data?: AuthSeedData;
    error?: string;
}

/** A refused call, carrying the status the exit code is read from. */
class SeedRequestError extends Error {
    public readonly status: number;

    public constructor(message: string, status: number) {
        super(message);
        this.name = "SeedRequestError";
        this.status = status;
    }
}

const failure = (logger: Logger, error: string, code: number): AuthCommandResult => {
    logger.error(error);

    return { code, error };
};

interface PlannedUser {
    password?: string;
    passwordEnv?: string;
    user: SeedUser;
}

/**
 * Pair every user with its password, read from the environment variable the file or `--password-env` names. A variable
 * that is named but unset or empty is refused, listing names only, so a CI job with a missing secret fails here instead
 * of seeding accounts nobody can sign in to.
 */
const resolvePasswords = (
    file: SeedFile,
    defaultEnv: string | undefined,
    environment: Record<string, string | undefined>,
): { error: string } | { planned: PlannedUser[] } => {
    const planned = file.users.map((user): PlannedUser => {
        const source = user.passwordEnv ?? defaultEnv; // secret-scanner:allow -- an environment variable name, not a credential
        const value = source === undefined ? undefined : environment[source];

        return { password: value === undefined || value === "" ? undefined : value, passwordEnv: source, user };
    });
    const missing = [...new Set(planned.filter((entry) => entry.passwordEnv !== undefined && entry.password === undefined).map((entry) => entry.passwordEnv))];

    if (missing.length > 0) {
        return { error: `password environment variable ${missing.length === 1 ? "is" : "variables are"} not set: ${missing.join(", ")}` };
    }

    return { planned };
};

const planOf = (file: SeedFile, planned: PlannedUser[]): AuthSeedPlan => {
    return {
        organizations: file.organizations.map(({ members, name, owner, slug }) => {
            return {
                members: members.map(({ email, role }) => {
                    return { email, role };
                }),
                name,
                owner,
                slug,
            };
        }),
        users: planned.map(({ passwordEnv, user }) => {
            return { email: user.email, passwordEnv, role: user.role };
        }),
    };
};

const printPlan = (logger: Logger, file: SeedFile, planned: PlannedUser[]): void => {
    for (const { passwordEnv, user } of planned) {
        logger.info(
            `would ensure user ${user.email}${user.role === undefined ? "" : ` (role ${user.role})`}, ${passwordEnv === undefined ? "no password" : `password from $${passwordEnv}`}`,
        );
    }

    for (const organization of file.organizations) {
        logger.info(`would ensure organization ${organization.slug} (owner ${organization.owner}, ${String(organization.members.length)} listed member(s))`);
    }
};

const confirmRemoteTarget = async (options: AuthCommandOptions, file: SeedFile): Promise<AuthCommandResult | undefined> => {
    if (!targetsRemoteWorker({ prod: options.prod, url: options.url }) || options.yes === true) {
        return undefined;
    }

    if (!process.stdin.isTTY && options.confirm === undefined) {
        return failure(options.logger, "auth seed: refusing to write accounts to a non-local target without confirmation — re-run with --yes", EXIT_CODE.USAGE);
    }

    const confirmed = await (options.confirm ?? tuiConfirm)(
        `This will create or update ${String(file.users.length)} user(s) and ${String(file.organizations.length)} organization(s) on ${options.url ?? "the production worker"}. Continue?`,
    );

    if (!confirmed) {
        options.logger.info("auth seed: aborted");

        return { code: EXIT_CODE.CANCELLED, error: "auth seed: aborted at the confirmation prompt" };
    }

    return undefined;
};

/** The plane's calls this command makes, over one base URL and bearer. */
const createPlane = (baseUrl: string, token: string, fetchImpl: FetchLike) => {
    const call = async <T>(path: string, method: "GET" | "POST", body?: unknown): Promise<T> => {
        const response = await fetchImpl(`${baseUrl}${AUTH_BASE}${path}`, {
            body: body === undefined ? undefined : JSON.stringify(body),
            headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
            method,
        });
        const answer = await response.text();

        if (!response.ok) {
            const reason =
                response.status === 403
                    ? "the root admin token is required (a named admin token cannot create accounts or write memberships)"
                    : `HTTP ${String(response.status)}: ${displaySafe(answer)}`;

            throw new SeedRequestError(`${method} ${path}: ${reason}`, response.status);
        }

        try {
            return JSON.parse(answer) as T;
        } catch {
            // The parse error quotes the body raw, terminal controls included.
            throw new SeedRequestError(`${method} ${path}: the worker's answer is not JSON`, response.status);
        }
    };

    /** Every row of a paged listing: a member or organization past the first page must not look absent. */
    const listAll = async (path: string, query: string): Promise<Record<string, unknown>[]> => {
        const rows: Record<string, unknown>[] = [];

        for (;;) {
            // eslint-disable-next-line no-await-in-loop -- each page's offset depends on the rows already read
            const page = await call<{ rows: Record<string, unknown>[]; total: number }>(
                `${path}?${query}limit=${String(PAGE)}&offset=${String(rows.length)}`,
                "GET",
            );

            rows.push(...page.rows);

            if (page.rows.length === 0 || rows.length >= page.total) {
                return rows;
            }
        }
    };

    return { call, listAll };
};

type Plane = ReturnType<typeof createPlane>;

const roleOf = (row: Record<string, unknown>): string => (typeof row["role"] === "string" ? row["role"] : "");

/** Bring one organization in line: found by slug, else created with its owner; then every listed member holds its role. */
const ensureOrganization = async (
    plane: Plane,
    organization: SeedOrganization,
    userIds: ReadonlyMap<string, string>,
    bySlug: Map<unknown, Record<string, unknown>>,
): Promise<SeededOrganization> => {
    const ownerId = userIds.get(organization.owner) as string;
    const existing = bySlug.get(organization.slug);
    let organizationId: string;
    let created = false;
    let renamed = false;

    if (existing === undefined) {
        const row = await plane.call<{ id: string }>("/organizations/create", "POST", { name: organization.name, ownerId, slug: organization.slug });

        organizationId = row.id;
        created = true;
        bySlug.set(organization.slug, { id: row.id, name: organization.name, slug: organization.slug });
    } else {
        organizationId = existing["id"] as string;

        // The slug is the lookup key, so a name changed in the file is an update to the row it finds.
        if (existing["name"] !== organization.name) {
            await plane.call("/organizations/update", "POST", { name: organization.name, organizationId });
            renamed = true;
        }
    }

    const members = await plane.listAll("/organizations/members", `organizationId=${encodeURIComponent(organizationId)}&`);
    // The owner is a member with the owner role whether or not the file lists it.
    const wanted = new Map<string, string>([[organization.owner, "owner"], ...organization.members.map((member) => [member.email, member.role] as const)]);
    let membersAdded = 0;
    let rolesChanged = 0;

    for (const [email, role] of wanted) {
        const userId = userIds.get(email) as string;
        const current = members.find((row) => row["userId"] === userId);

        if (current === undefined) {
            // eslint-disable-next-line no-await-in-loop -- members are written one at a time so a failure names the member
            await plane.call("/organizations/members/add", "POST", { organizationId, role, userId });
            membersAdded += 1;
        } else if (roleOf(current) !== role) {
            // eslint-disable-next-line no-await-in-loop -- see above
            await plane.call("/organizations/members/role", "POST", { memberId: current["id"], role });
            rolesChanged += 1;
        }
    }

    return { created, membersAdded, renamed, rolesChanged, slug: organization.slug };
};

/** Tallies a run: the rows it produced, the failures it hit, and the exit code the first of them maps to. */
const createRun = (logger: Logger, format: OutputFormat | undefined) => {
    const data: AuthSeedData = { failures: [], organizations: [], users: [] };
    let code: number = EXIT_CODE.SUCCESS;

    return {
        data,
        exit: (): AuthCommandResult =>
            code === EXIT_CODE.SUCCESS ? { code, data } : { code, data, error: `auth seed: ${String(data.failures.length)} failure(s)` },
        fail: (label: string, error: unknown): void => {
            const message = error instanceof Error ? error.message : String(error);

            data.failures.push(`${label}: ${message}`);
            logger.error(`${label}: ${message}`);

            if (code === EXIT_CODE.SUCCESS) {
                code = error instanceof SeedRequestError ? exitCodeForStatus(error.status) : EXIT_CODE.FAILURE;
            }
        },
        say: (message: string): void => {
            if (format !== "json") {
                logger.success(message);
            }
        },
    };
};

type Run = ReturnType<typeof createRun>;

/** Ensure every user, one at a time so a failure names the user; returns the id each email resolved to. */
const ensureUsers = async (plane: Plane, planned: PlannedUser[], run: Run): Promise<Map<string, string>> => {
    const userIds = new Map<string, string>();

    for (const { password, user } of planned) {
        try {
            // eslint-disable-next-line no-await-in-loop -- users are ensured one at a time so a failure names the user
            const result = await plane.call<{ created: boolean; user: { id: string } }>("/users/ensure", "POST", {
                data: user.data,
                email: user.email,
                emailVerified: user.emailVerified,
                name: user.name,
                password,
                role: user.role,
            });

            userIds.set(user.email, result.user.id);
            run.data.users.push({ created: result.created, email: user.email, id: result.user.id });
            run.say(`${result.created ? "created" : "updated"} user ${user.email}`);
        } catch (error) {
            run.fail(`user ${user.email}`, error);
        }
    }

    return userIds;
};

/** Whether the plane has the organization capability; a refused capability read is a failure, not a skip. */
const hasOrganizationCapability = async (plane: Plane, logger: Logger, run: Run): Promise<boolean> => {
    try {
        const capabilities = await plane.call<{ organization?: boolean }>("/capabilities", "GET");

        if (capabilities.organization !== true) {
            logger.warn("organizations skipped: this worker's auth plane has no organization capability (enable better-auth's organization plugin)");
        }

        return capabilities.organization === true;
    } catch (error) {
        run.fail("capabilities", error);

        return false;
    }
};

const ensureOrganizations = async (plane: Plane, organizations: SeedOrganization[], userIds: ReadonlyMap<string, string>, run: Run): Promise<void> => {
    let bySlug: Map<unknown, Record<string, unknown>>;

    // Read once: a listing pages through every organization on the worker, which is too much to repeat per entry.
    try {
        const rows = await plane.listAll("/organizations", "");

        bySlug = new Map(rows.map((row) => [row["slug"], row]));
    } catch (error) {
        run.fail("organizations", error);

        return;
    }

    for (const organization of organizations) {
        const absent = [organization.owner, ...organization.members.map((member) => member.email)].filter((email) => !userIds.has(email));

        if (absent.length > 0) {
            run.fail(`organization ${organization.slug}`, new Error(`skipped: ${absent.join(", ")} could not be ensured`));

            continue;
        }

        try {
            // eslint-disable-next-line no-await-in-loop -- organizations are written one at a time so a failure names the organization
            const result = await ensureOrganization(plane, organization, userIds, bySlug);

            const renamed = result.renamed ? "renamed, " : "";

            run.data.organizations.push(result);
            run.say(
                result.created
                    ? `created organization ${result.slug}`
                    : `organization ${result.slug}: ${renamed}${String(result.membersAdded)} member(s) added, ${String(result.rolesChanged)} role(s) changed`,
            );
        } catch (error) {
            run.fail(`organization ${organization.slug}`, error);
        }
    }
};

const seedAccounts = async (plane: Plane, file: SeedFile, planned: PlannedUser[], options: AuthCommandOptions): Promise<AuthCommandResult> => {
    const run = createRun(options.logger, options.format);
    const userIds = await ensureUsers(plane, planned, run);

    if (file.organizations.length > 0 && (await hasOrganizationCapability(plane, options.logger, run))) {
        await ensureOrganizations(plane, file.organizations, userIds, run);
    }

    return run.exit();
};

const runAuthSeed = async (options: AuthCommandOptions): Promise<AuthCommandResult> => {
    const { logger } = options;
    const cwd = options.cwd ?? process.cwd();

    if (options.file === undefined || options.file === "") {
        return failure(logger, "Usage: lunora auth seed <file> [--password-env <NAME>] [--dry-run] [--prod --url <url>] [--yes]", EXIT_CODE.USAGE);
    }

    if (options.prod === true && options.url === undefined) {
        return failure(logger, "--prod requires an explicit --url", EXIT_CODE.USAGE);
    }

    let source: string;

    try {
        source = readFileSync(resolve(cwd, options.file), "utf8");
    } catch (error) {
        return failure(logger, `auth seed: cannot read ${options.file}: ${error instanceof Error ? error.message : String(error)}`, EXIT_CODE.NOT_FOUND);
    }

    const parsed = parseSeedFile(source);

    if ("error" in parsed) {
        return failure(logger, `auth seed: ${options.file}: ${parsed.error}`, EXIT_CODE.USAGE);
    }

    const passwords = resolvePasswords(parsed.file, options.passwordEnv, options.environment ?? process.env);

    if ("error" in passwords) {
        return failure(logger, `auth seed: ${passwords.error}`, EXIT_CODE.USAGE);
    }

    if (options.dryRun === true) {
        if (options.format !== "json") {
            printPlan(logger, parsed.file, passwords.planned);
        }

        logger.info("dry run — nothing was sent");

        return { code: 0, data: { failures: [], organizations: [], plan: planOf(parsed.file, passwords.planned), users: [] } };
    }

    const baseUrl = resolveAdminBaseUrl(options.url, logger, cwd);

    if (baseUrl === undefined) {
        return { code: EXIT_CODE.USAGE, error: "could not resolve a usable worker URL" };
    }

    const { token } = await resolveAdminCredential({ cwd, token: options.token, url: baseUrl });

    if (!token) {
        return failure(
            logger,
            "root admin token required — pass --token, set LUNORA_ADMIN_TOKEN, or add it to .dev.vars (local targets only); behind Cloudflare Access, `lunora access login <url> --client-id <id>`",
            EXIT_CODE.AUTH,
        );
    }

    const aborted = await confirmRemoteTarget(options, parsed.file);

    if (aborted !== undefined) {
        return aborted;
    }

    return seedAccounts(createPlane(baseUrl, token, options.fetchImpl ?? adminFetch), parsed.file, passwords.planned, options);
};

const runAuthCommand = async (options: AuthCommandOptions): Promise<AuthCommandResult> => {
    if (options.subcommand !== "seed") {
        return failure(options.logger, `auth: unknown subcommand "${options.subcommand ?? ""}" — expected seed`, EXIT_CODE.USAGE);
    }

    return runAuthSeed(options);
};

/** `lunora auth` handler (lazy-loaded via the command's `loader`). */
const execute: CommandHandler<AuthOptions> = defineHandler<AuthOptions, AuthSeedData>(async ({ argument, cwd, format, logger, options }) => {
    const result = await runAuthCommand({
        cwd,
        dryRun: options.dryRun === true,
        file: argument[1],
        format,
        logger,
        passwordEnv: options.passwordEnv,
        prod: options.prod === true,
        subcommand: argument[0],
        token: options.token,
        // Not the linked production URL: a write to production names its target with an explicit --url.
        url: options.url,
        yes: options.yes === true,
    });

    return { code: result.code, data: result.data, error: result.error };
});

export { execute, runAuthCommand };
export type { AuthCommandOptions, AuthCommandResult, AuthSeedData, AuthSeedPlan };
