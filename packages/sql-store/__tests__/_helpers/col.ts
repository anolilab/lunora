import type { ValidatorLike } from "@lunora/shard-engine";

/** A column validator of `kind`, NOT NULL unless `extra` says otherwise. */
const col = (kind: string, extra: Record<string, unknown> = {}): ValidatorLike => {
    return { _meta: { column: { notNull: true, ...extra } }, kind };
};

export default col;
