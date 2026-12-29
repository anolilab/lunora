/** An in-memory `SqlStorage` that recognises the statements `EventLogDO` issues. */

interface StoredRow {
    client_id: string | null;
    parent_seq: number | null;
    payload: string;
    seq: number;
    session_id: string | null;
    timestamp: number;
    type: string;
}

const createMockSql = (): { exec: (query: string, ...params: unknown[]) => { toArray: () => StoredRow[] } } => {
    const tables = new Map<string, StoredRow[]>([["events", []]]);

    const sql = {
        exec(query: string, ...params: unknown[]): { toArray: () => StoredRow[] } {
            const upper = query.trim().toUpperCase();

            // CREATE TABLE
            if (upper.startsWith("CREATE TABLE")) {
                const m = query.match(/CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(\w+)/i);
                if (m && !tables.has(m[1]!)) {
                    tables.set(m[1]!, []);
                }
                return { toArray: () => [] };
            }

            // INSERT
            if (upper.startsWith("INSERT")) {
                const m = query.match(/INSERT\s+INTO\s+(\w+)/i);
                if (m) {
                    const table = tables.get(m[1]!);
                    if (table) {
                        // params: [seq, type, payload, timestamp, client_id, session_id, parent_seq]
                        const row: StoredRow = {
                            seq: params[0] as number,
                            type: params[1] as string,
                            payload: params[2] as string,
                            timestamp: params[3] as number,
                            client_id: (params[4] as string | null) ?? null,
                            session_id: (params[5] as string | null) ?? null,
                            parent_seq: (params[6] as number | null) ?? null,
                        };
                        table.push(row);
                    }
                }
                return { toArray: () => [] };
            }

            // SELECT COALESCE(MAX(seq), -1) + 1 AS next_seq
            if (upper.includes("COALESCE") && upper.includes("MAX(SEQ)")) {
                const table = tables.get("events") ?? [];
                const maxSeq = table.length > 0 ? Math.max(...table.map((r) => r.seq)) : -1;
                const nextSeq = maxSeq + 1;
                return { toArray: () => [{ next_seq: nextSeq } as unknown as StoredRow] };
            }

            // SELECT COUNT(*) AS count
            if (upper.includes("COUNT(*)") && upper.includes("EVENTS")) {
                const table = tables.get("events") ?? [];
                return { toArray: () => [{ count: table.length } as unknown as StoredRow] };
            }

            // SELECT ... FROM events
            if (upper.includes("FROM EVENTS")) {
                let table = [...(tables.get("events") ?? [])];

                // WHERE seq >= ?
                const seqMatch = query.match(/WHERE\s+seq\s*>=\s*\?/i);
                if (seqMatch && params.length > 0) {
                    const since = Number(params[0]);
                    table = table.filter((r) => r.seq >= since);
                }

                // ORDER BY seq ASC — applied BEFORE the limit, as SQLite does.
                table.sort((a, b) => a.seq - b.seq);

                // LIMIT ? (bound — the handlers' form) or LIMIT <n>
                const limitMatch = query.match(/LIMIT\s+(\?|\d+)/i);
                if (limitMatch) {
                    const limit = limitMatch[1] === "?" ? Number(params.at(-1)) : Number(limitMatch[1]);
                    table = table.slice(0, limit);
                }

                return { toArray: () => table };
            }

            return { toArray: () => [] };
        },
    };

    return sql;
};

export { createMockSql };
