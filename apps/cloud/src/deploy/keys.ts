/**
 * Deploy-key format + crypto helpers. A key encodes its
 * own target so the deploy API can resolve org/project from the key alone,
 * shaped `type:organizationId[:projectId]|secret`. Only the SHA-256 hash is
 * ever stored; the plaintext is shown once at issuance.
 */
import { sha256Hex, toHex } from "../../../../shared/hex";
import type { DeployKind } from "../provision-contract";

export { sha256Hex } from "../../../../shared/hex";

export interface ParsedDeployKey {
    organizationId: string;
    projectId?: string;
    secret: string;
    type: DeployKind;
}

const DEPLOY_KEY_RE = /^(production|dev|preview):([^|]+)\|(.+)$/u;

/** A fresh 256-bit secret, hex-encoded. */
export const randomSecret = (): string => {
    const bytes = new Uint8Array(32);

    crypto.getRandomValues(bytes);

    return toHex(bytes.buffer);
};

/** SHA-256 hex of raw bytes — used for content-addressing the worker bundle. */
export const sha256HexBytes = async (data: ArrayBuffer): Promise<string> => toHex(await crypto.subtle.digest("SHA-256", data));

/** SHA-256 hex of the full key string — what gets stored and compared. */
export const hashDeployKey = (key: string): Promise<string> => sha256Hex(key);

export const formatDeployKey = (parts: ParsedDeployKey): string => {
    const scope = parts.projectId ? `${parts.organizationId}:${parts.projectId}` : parts.organizationId;

    return `${parts.type}:${scope}|${parts.secret}`;
};

/** Parse a presented key back into its parts, or `null` if malformed. */
export const parseDeployKey = (key: string): ParsedDeployKey | null => {
    const match = DEPLOY_KEY_RE.exec(key);

    if (!match) {
        return null;
    }

    const type = match[1] as DeployKind;
    const [organizationId, projectId] = (match[2] ?? "").split(":");
    const secret = match[3] ?? "";

    if (!organizationId) {
        return null;
    }

    return { organizationId, ...(projectId ? { projectId } : {}), secret, type };
};
