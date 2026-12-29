import type { CloudflareApi, DnsRecord } from "../../src/cloudflare/api";

/** A zone in memory behind the DNS methods; `fail` makes a method throw for matching names. */
const memoryDnsZone = (
    records: DnsRecord[] = [],
    fail: { create?: string; delete?: string; list?: boolean } = {},
): { api: CloudflareApi; records: DnsRecord[]; writes: string[] } => {
    let sequence = 0;
    const writes: string[] = [];
    const api: CloudflareApi = {
        createCustomHostname: () => Promise.reject(new Error("unused")),
        deleteCustomHostname: () => Promise.reject(new Error("unused")),
        findCustomHostname: () => Promise.reject(new Error("unused")),
        getCustomHostname: () => Promise.reject(new Error("unused")),
        createDnsRecord: ({ content, name, type }) => {
            if (fail.create !== undefined && name.includes(fail.create)) {
                return Promise.reject(new Error("rate limited"));
            }

            sequence += 1;
            records.push({ content, id: `new_${String(sequence)}`, name, type });
            writes.push(`create ${type} ${name} ${content}`);

            return Promise.resolve({ id: `new_${String(sequence)}` });
        },
        deleteDnsRecord: ({ id }) => {
            const index = records.findIndex((record) => record.id === id);
            const record = records[index];

            if (fail.delete !== undefined && record?.name.includes(fail.delete)) {
                return Promise.reject(new Error("upstream 500"));
            }

            writes.push(`delete ${record?.type ?? "?"} ${record?.name ?? "?"}`);
            records.splice(index, 1);

            return Promise.resolve();
        },
        exportD1Database: () => Promise.reject(new Error("unused")),
        listDnsRecords: ({ name }) => Promise.resolve(records.filter((record) => record.name === name)),
        listDnsRecordsUnder: ({ domain }) =>
            fail.list === true
                ? Promise.reject(new Error("cloudflare is down"))
                : Promise.resolve({ records: records.filter((record) => record.name.endsWith(`.${domain}`)), truncated: false }),
    };

    return { api, records, writes };
};

export default memoryDnsZone;
