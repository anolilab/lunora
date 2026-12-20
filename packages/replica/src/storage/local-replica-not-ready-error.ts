/**
 * Thrown by `localQuery` while the replica cannot be read: still opening, the identity not yet known,
 * or storage failed to open. A read of an empty table would look like "no rows"; this says "not known".
 */
class LocalReplicaNotReadyError extends Error {
    public constructor(message: string, options?: { cause?: unknown }) {
        super(message, options);
        this.name = "LocalReplicaNotReadyError";
    }
}

export default LocalReplicaNotReadyError;
