import type { OpfsDirectory, OpfsLocks } from "../../src/storage/byte-stores";

type OpfsFileHandle = Awaited<ReturnType<OpfsDirectory["getFileHandle"]>>;

/** An in-memory stand-in for the File System Access directory handle, so the real OPFS store code runs in Node. */
export const fakeOpfsDirectory = (): {
    files: Map<string, Uint8Array>;
    getFileHandle: (name: string, options?: { create?: boolean }) => Promise<OpfsFileHandle>;
    removeEntry: (name: string) => Promise<void>;
} => {
    const files = new Map<string, Uint8Array>();
    const notFound = () => Object.assign(new Error("not found"), { name: "NotFoundError" });

    return {
        files,
        getFileHandle: async (name: string, options?: { create?: boolean }) => {
            if (!files.has(name) && options?.create !== true) {
                throw notFound();
            }

            return {
                createWritable: async () => {
                    let pending: Uint8Array | undefined;

                    return {
                        // Committed on close, like the real swap file.
                        close: async () => {
                            files.set(name, pending ?? new Uint8Array());
                        },
                        write: async (data: Uint8Array) => {
                            pending = new Uint8Array(data);
                        },
                    };
                },
                getFile: async () => {
                    const bytes = files.get(name) as Uint8Array;

                    return { arrayBuffer: async () => new Uint8Array(bytes).buffer };
                },
            };
        },
        removeEntry: async (name: string) => {
            if (!files.delete(name)) {
                throw notFound();
            }
        },
    };
};

/** Exclusive named locks like `navigator.locks`: a request waits until every earlier one on the same name finished. */
export const fakeLocks = (): OpfsLocks & { held: string[] } => {
    const tails = new Map<string, Promise<unknown>>();
    const held: string[] = [];

    return {
        held,
        request: async <T>(name: string, callback: () => Promise<T>): Promise<T> => {
            const previous = tails.get(name) ?? Promise.resolve();
            const run = (async (): Promise<T> => {
                await previous;
                held.push(name);

                return callback();
            })();

            tails.set(
                name,
                run.catch(() => undefined),
            );

            return run;
        },
    };
};
