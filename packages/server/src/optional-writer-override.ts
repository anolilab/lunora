/**
 * Spread-friendly override for an OPTIONAL writer method (`rankBefore`, `rankPageRows`): adds `key`
 * only when `base` carries it. The D1/sql-store writer omits both, and must stay without them.
 */
const optionalWriterOverride = <F>(key: string, base: F | undefined, build: (base: F) => unknown): Record<string, unknown> =>
    base ? { [key]: build(base) } : {};

// eslint-disable-next-line import/prefer-default-export -- named export keeps the re-export chain through the module uniform (same rationale as `estimate-bytes.ts`/`serialize-sql.ts`).
export { optionalWriterOverride };
