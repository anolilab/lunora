/**
 * The request service: open, cancel and extend a data-subject request. It works
 * against a {@link RequestStore} port, so the rules are tested in memory, and the
 * app's `ctx.db` implements the port in the mutations that call this.
 *
 * Every clock value is passed in. The service never reads the wall clock, so a
 * replayed call gives the same result.
 */
import { LunoraError } from "@lunora/errors";

import type { DeadlinePolicy } from "./deadlines";
import { DEFAULT_DEADLINES, dueAt, extendedDueAt } from "./deadlines";
import type { RequestStatus, RequestType } from "./lifecycle";
import { canCancel, canExtend, erasureGraceUntil, isTerminal, transition } from "./lifecycle";

/** A request as the service sees it. */
interface RequestRecord {
    readonly dueAt: Date;
    readonly erasureGraceUntil?: Date;
    /** When the archive stops being downloadable. */
    readonly expiresAt?: Date;
    readonly extendedDueAt?: Date;
    readonly id: string;
    /** A failed erasure that stopped before its tombstone. Absent blocks exports, as a failure after deletion does. */
    readonly nothingErased?: boolean;
    readonly reason?: string;
    readonly receivedAt: Date;
    readonly status: RequestStatus;
    /** Where the finished archive is kept, once the request is ready. */
    readonly storageKey?: string;
    readonly subjectId: string;
    readonly type: RequestType;
}

/** The storage the service needs. The app implements it over `ctx.db`. */
interface RequestStore {
    addEvent: (requestId: string, at: Date, kind: string, detail?: string) => Promise<void>;

    /**
     * Apply the patch only if the request still holds `from`, and report whether it did. The host must
     * make the check and the write one step, so two callers that both read `from` cannot both win.
     */
    claim: (
        id: string,
        from: RequestStatus,
        patch: Partial<Omit<RequestRecord, "id">>,
        guard?: Partial<Pick<RequestRecord, "extendedDueAt">>,
    ) => Promise<boolean>;
    /** The subject's request of this type that is not yet terminal, if any. */
    findOpen: (subjectId: string, type: RequestType) => Promise<RequestRecord | undefined>;
    get: (id: string) => Promise<RequestRecord | undefined>;
    insert: (record: RequestRecord) => Promise<void>;
    /** Every request of the subject, in every status. Erasure deletes the files each one wrote. */
    listForSubject: (subjectId: string) => Promise<ReadonlyArray<RequestRecord>>;
    /** Every request that is not yet terminal, for the deadline sweep. */
    listOpen: () => Promise<ReadonlyArray<RequestRecord>>;
    update: (id: string, patch: Partial<Omit<RequestRecord, "id">>) => Promise<void>;
}

/** Inputs that come from the caller and the app's settings. */
interface ErasureSettings {
    readonly drainBudgetDays: number;
    /** The sign-in window an erasure needs, in milliseconds. Account deletion uses 24 hours. */
    readonly freshAgeMs: number;
    readonly graceDays: number;
}

const requireRequest = async (store: RequestStore, id: string): Promise<RequestRecord> => {
    const record = await store.get(id);

    if (record === undefined) {
        throw new LunoraError("NOT_FOUND", `No privacy request with id ${id}.`);
    }

    return record;
};

// An age the app could not compute (NaN from a bad date, a missing claim) or one from the future is
// not proof of a recent sign-in, so only a finite age inside the window counts.
const isFresh = (sessionAgeMs: number | undefined, freshAgeMs: number): boolean =>
    sessionAgeMs !== undefined && Number.isFinite(sessionAgeMs) && sessionAgeMs >= 0 && sessionAgeMs <= freshAgeMs;

// Serialize opening one (subject, type) inside an isolate; the database unique
// index on the request's openKey is the cross-isolate guard.
const openLocks = new Map<string, Promise<unknown>>();

const withOpenLock = async <T>(key: string, work: () => Promise<T>): Promise<T> => {
    const previous = openLocks.get(key) ?? Promise.resolve();
    const current = previous.catch(() => undefined).then(work);

    openLocks.set(key, current);

    try {
        return await current;
    } finally {
        if (openLocks.get(key) === current) {
            openLocks.delete(key);
        }
    }
};

/** Open a request, or refuse when the subject already has one open. */
const openRequest = async (
    store: RequestStore,
    input: { deadlines?: DeadlinePolicy; erasure?: ErasureSettings; id: string; now: Date; sessionAgeMs?: number; subjectId: string; type: RequestType },
): Promise<RequestRecord> => {
    if (input.type === "erasure" && input.erasure !== undefined && !isFresh(input.sessionAgeMs, input.erasure.freshAgeMs)) {
        throw new LunoraError("PRIVACY_SESSION_NOT_FRESH", "Sign in again to request erasure.");
    }

    return withOpenLock(`${input.subjectId}\u0000${input.type}`, async () => {
        const open = await store.findOpen(input.subjectId, input.type);

        // A terminal request the app's store still returns (an expired export) does not block a new one.
        if (open !== undefined && !isTerminal(open.status)) {
            throw new LunoraError("PRIVACY_REQUEST_OPEN", `This subject already has an open ${input.type} request.`);
        }

        const { erasure } = input;
        const due = dueAt(input.now, input.deadlines ?? DEFAULT_DEADLINES);
        const starts: RequestStatus = input.type === "erasure" && erasure !== undefined && erasure.graceDays > 0 ? "grace" : "received";
        const record: RequestRecord = {
            dueAt: due,
            id: input.id,
            receivedAt: input.now,
            status: starts,
            subjectId: input.subjectId,
            type: input.type,
            ...(input.type === "erasure" && erasure !== undefined
                ? { erasureGraceUntil: erasureGraceUntil(input.now, due, erasure.graceDays, erasure.drainBudgetDays) }
                : {}),
        };

        try {
            await store.insert(record);
        } catch (error) {
            const raced = await store.findOpen(input.subjectId, input.type);

            if (raced !== undefined && !isTerminal(raced.status)) {
                throw new LunoraError("PRIVACY_REQUEST_OPEN", `This subject already has an open ${input.type} request.`);
            }

            throw error;
        }

        await store.addEvent(record.id, input.now, "received");

        return record;
    });
};

/** Cancel a request the subject may still cancel. */
const cancelRequest = async (store: RequestStore, input: { id: string; now: Date }): Promise<RequestRecord> => {
    const record = await requireRequest(store, input.id);

    if (!canCancel(record.type, record.status)) {
        throw new LunoraError("UNPROCESSABLE", `A ${record.type} request in "${record.status}" can no longer be cancelled.`);
    }

    const status = transition(record.status, "cancelled");

    // Conditional on the status read above: a run that started in the meantime must not be overwritten.
    if (!(await store.claim(record.id, record.status, { status }))) {
        throw new LunoraError("UNPROCESSABLE", `A ${record.type} request can no longer be cancelled.`);
    }

    await store.addEvent(record.id, input.now, "cancelled");

    return { ...record, status };
};

/** Extend a request once, and only while the first month is still running. */
const extendRequest = async (store: RequestStore, input: { deadlines?: DeadlinePolicy; id: string; now: Date; reason: string }): Promise<RequestRecord> => {
    const record = await requireRequest(store, input.id);

    if (isTerminal(record.status) || !canExtend(record, input.now)) {
        throw new LunoraError("UNPROCESSABLE", "This request cannot be extended any more.");
    }

    const extended = extendedDueAt(record.receivedAt, input.deadlines ?? DEFAULT_DEADLINES);

    if (!(await store.claim(record.id, record.status, { extendedDueAt: extended, reason: input.reason }, { extendedDueAt: record.extendedDueAt }))) {
        throw new LunoraError("UNPROCESSABLE", "This request cannot be extended any more.");
    }

    await store.addEvent(record.id, input.now, "extended", input.reason);

    return { ...record, extendedDueAt: extended, reason: input.reason };
};

export { cancelRequest, type ErasureSettings, extendRequest, openRequest, type RequestRecord, type RequestStore, requireRequest };
