/**
 * The accounts file `lunora auth seed` reads: parsed and validated before anything is sent, so a typo costs an
 * exit code and not a half-seeded worker. Pure (a string in, a plan or a reason out), which is what the tests lean on.
 */

interface SeedUser {
    data?: Record<string, unknown>;
    email: string;
    emailVerified: boolean;
    name: string;
    /** Name of the environment variable holding the password; never the password itself. */
    passwordEnv?: string;
    role?: string;
}

interface SeedMember {
    email: string;
    role: string;
}

interface SeedOrganization {
    members: SeedMember[];
    name: string;
    /** Email of the user who owns the organization; always one of the file's users. */
    owner: string;
    slug: string;
}

interface SeedFile {
    organizations: SeedOrganization[];
    users: SeedUser[];
}

const USER_KEYS = new Set(["data", "email", "emailVerified", "name", "passwordEnv", "role"]);
const ORGANIZATION_KEYS = new Set(["members", "name", "owner", "slug"]);
const MEMBER_KEYS = new Set(["email", "role"]);
const ENV_NAME = /^[A-Z_a-z]\w*$/u;

/** The slug the auth plane would derive from this text. Mirrors the plane's own, so a slug it would rewrite is refused here and runs stay idempotent. */
const slugify = (value: string): string =>
    value
        .toLowerCase()
        .replaceAll(/[^\da-z]+/g, "-")
        .replaceAll(/^-|-$/g, "");

/**
 * The address form the auth plane matches accounts by (`canonicalEmail` in `@lunora/auth`, which the CLI does not depend
 * on). Duplicate and membership checks must use it: two spellings it folds together are one account on the worker.
 */
const canonicalEmail = (email: string): string => email.trim().normalize("NFC").toLowerCase().normalize("NFC");

/**
 * The address shape the auth plane's sign-up invitations accept (`looksLikeEmail` in `@lunora/auth`'s invite-only
 * module): a local part, exactly one `@`, and a dotted domain. Checked here so a typo fails before any request.
 */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+$/;

const looksLikeEmail = (email: string): boolean => {
    if (!EMAIL_SHAPE.test(email)) {
        return false;
    }

    const domain = email.slice(email.indexOf("@") + 1);

    return domain.includes(".") && !domain.startsWith(".") && !domain.endsWith(".");
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value.trim() : undefined);

/** The first key outside `allowed`, as a refusal that names it. A `password` key gets the reason it is refused. */
const unknownKey = (value: Record<string, unknown>, allowed: ReadonlySet<string>, where: string): string | undefined => {
    const key = Object.keys(value).find((candidate) => !allowed.has(candidate));

    if (key === undefined) {
        return undefined;
    }

    return key === "password"
        ? `${where}: \`password\` is not accepted in the file (it would land in the repository); name an environment variable in \`passwordEnv\` instead`
        : `${where}: unknown key \`${key}\``;
};

const parseUser = (value: unknown, index: number): { error: string } | { user: SeedUser } => {
    const where = `users[${String(index)}]`;

    if (!isRecord(value)) {
        return { error: `${where}: expected an object` };
    }

    const unknown = unknownKey(value, USER_KEYS, where);

    if (unknown !== undefined) {
        return { error: unknown };
    }

    const rawEmail = text(value["email"]);
    const email = rawEmail === undefined ? undefined : canonicalEmail(rawEmail);
    const name = text(value["name"]);

    if (email === undefined || !looksLikeEmail(email)) {
        return { error: `${where}: \`email\` must be an email address` };
    }

    if (name === undefined) {
        return { error: `${where}: \`name\` is required` };
    }

    if (value["role"] !== undefined && text(value["role"]) === undefined) {
        return { error: `${where}: \`role\` must be a non-empty string` };
    }

    if (value["emailVerified"] !== undefined && typeof value["emailVerified"] !== "boolean") {
        return { error: `${where}: \`emailVerified\` must be a boolean` };
    }

    if (value["data"] !== undefined && !isRecord(value["data"])) {
        return { error: `${where}: \`data\` must be an object` };
    }

    const passwordEnv = value["passwordEnv"] === undefined ? undefined : text(value["passwordEnv"]);

    if (value["passwordEnv"] !== undefined && (passwordEnv === undefined || !ENV_NAME.test(passwordEnv))) {
        return { error: `${where}: \`passwordEnv\` must be an environment variable name` };
    }

    return {
        user: {
            data: value["data"],
            email,
            emailVerified: value["emailVerified"] !== false,
            name,
            passwordEnv,
            role: text(value["role"]),
        },
    };
};

const parseMember = (value: unknown, where: string): { error: string } | { member: SeedMember } => {
    if (!isRecord(value)) {
        return { error: `${where}: expected an object` };
    }

    const unknown = unknownKey(value, MEMBER_KEYS, where);
    const rawEmail = text(value["email"]);
    const email = rawEmail === undefined ? undefined : canonicalEmail(rawEmail);
    const role = text(value["role"]);

    if (unknown !== undefined) {
        return { error: unknown };
    }

    return email === undefined || role === undefined ? { error: `${where}: \`email\` and \`role\` are required` } : { member: { email, role } };
};

const parseMembers = (raw: unknown, where: string, owner: string, users: ReadonlySet<string>): { error: string } | { members: SeedMember[] } => {
    if (!Array.isArray(raw)) {
        return { error: `${where}: \`members\` must be an array` };
    }

    const members: SeedMember[] = [];

    for (const [memberIndex, entry] of raw.entries()) {
        const memberWhere = `${where}.members[${String(memberIndex)}]`;
        const parsed = parseMember(entry, memberWhere);

        if ("error" in parsed) {
            return parsed;
        }

        const { email, role } = parsed.member;

        if (!users.has(email)) {
            return { error: `${memberWhere}: ${email} is not one of the file's users` };
        }

        if (members.some((member) => member.email === email)) {
            return { error: `${memberWhere}: ${email} is listed twice` };
        }

        // Demoting the last owner is refused by the plane, so a file that asks for it can never converge.
        if (email === owner && role !== "owner") {
            return { error: `${memberWhere}: ${owner} owns the organization, so its role must be "owner"` };
        }

        members.push(parsed.member);
    }

    return { members };
};

const parseOrganization = (value: unknown, index: number, users: ReadonlySet<string>): { error: string } | { organization: SeedOrganization } => {
    const where = `organizations[${String(index)}]`;

    if (!isRecord(value)) {
        return { error: `${where}: expected an object` };
    }

    const unknown = unknownKey(value, ORGANIZATION_KEYS, where);

    if (unknown !== undefined) {
        return { error: unknown };
    }

    const slug = text(value["slug"]);
    const name = text(value["name"]);
    const rawOwner = text(value["owner"]);
    const owner = rawOwner === undefined ? undefined : canonicalEmail(rawOwner);

    if (slug === undefined || name === undefined || owner === undefined) {
        return { error: `${where}: \`slug\`, \`name\` and \`owner\` are required` };
    }

    // The plane stores the slug it derives. One it would rewrite is never found again, so the next run would try to create it again.
    if (slugify(slug) !== slug) {
        return { error: `${where}: slug "${slug}" is not in canonical form — use "${slugify(slug)}"` };
    }

    if (!users.has(owner)) {
        return { error: `${where}: owner ${owner} is not one of the file's users` };
    }

    const members = parseMembers(value["members"] ?? [], where, owner, users);

    if ("error" in members) {
        return members;
    }

    return { organization: { members: members.members, name, owner, slug } };
};

const parseUsers = (raw: unknown[]): { error: string } | { users: SeedUser[] } => {
    const users: SeedUser[] = [];

    for (const [index, value] of raw.entries()) {
        const parsed = parseUser(value, index);

        if ("error" in parsed) {
            return parsed;
        }

        if (users.some((user) => user.email === parsed.user.email)) {
            return { error: `users[${String(index)}]: ${parsed.user.email} is listed twice` };
        }

        users.push(parsed.user);
    }

    return { users };
};

const parseOrganizations = (raw: unknown[], emails: ReadonlySet<string>): { error: string } | { organizations: SeedOrganization[] } => {
    const organizations: SeedOrganization[] = [];

    for (const [index, value] of raw.entries()) {
        const parsed = parseOrganization(value, index, emails);

        if ("error" in parsed) {
            return parsed;
        }

        if (organizations.some((organization) => organization.slug === parsed.organization.slug)) {
            return { error: `organizations[${String(index)}]: slug "${parsed.organization.slug}" is listed twice` };
        }

        organizations.push(parsed.organization);
    }

    return { organizations };
};

/** Parse the accounts file's text, or say what is wrong with it. */
const parseSeedFile = (source: string): { error: string } | { file: SeedFile } => {
    let raw: unknown;

    try {
        raw = JSON.parse(source);
    } catch (error) {
        return { error: `not valid JSON: ${error instanceof Error ? error.message : String(error)}` };
    }

    if (!isRecord(raw)) {
        return { error: "expected a JSON object with `users` and optionally `organizations`" };
    }

    const stray = unknownKey(raw, new Set(["organizations", "users"]), "file");

    if (stray !== undefined) {
        return { error: stray };
    }

    const rawUsers = raw["users"] ?? [];
    const rawOrganizations = raw["organizations"] ?? [];

    if (!Array.isArray(rawUsers) || !Array.isArray(rawOrganizations)) {
        return { error: "`users` and `organizations` must be arrays" };
    }

    const users = parseUsers(rawUsers);

    if ("error" in users) {
        return users;
    }

    const organizations = parseOrganizations(rawOrganizations, new Set(users.users.map((user) => user.email)));

    if ("error" in organizations) {
        return organizations;
    }

    if (users.users.length === 0 && organizations.organizations.length === 0) {
        return { error: "the file lists no users and no organizations" };
    }

    return { file: { organizations: organizations.organizations, users: users.users } };
};

export { parseSeedFile };
export type { SeedFile, SeedMember, SeedOrganization, SeedUser };
