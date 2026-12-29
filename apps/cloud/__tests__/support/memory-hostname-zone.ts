import type { CloudflareApi, CustomHostname } from "../../src/cloudflare/api";

interface HostnameZone {
    api: CloudflareApi;
    fail: { create?: Error; delete?: Error };
    hostnames: Map<string, CustomHostname>;
    zone: { api: CloudflareApi; zoneId: string };
}

/** A SaaS zone in memory, with per-method failure injection. */
const memoryHostnameZone = (zoneId: string, seed: CustomHostname[] = []): HostnameZone => {
    const hostnames = new Map(seed.map((hostname) => [hostname.id, hostname]));
    const fail: { create?: Error; delete?: Error } = {};
    let next = 0;
    const unused = (): Promise<never> => Promise.reject(new Error("not used by this test"));
    const api: CloudflareApi = {
        createCustomHostname: ({ hostname }) => {
            if (fail.create) {
                return Promise.reject(fail.create);
            }

            next += 1;

            const created: CustomHostname = { errors: [], hostname, id: `ch_new_${String(next)}`, sslStatus: "initializing", status: "pending" };

            hostnames.set(created.id, created);

            return Promise.resolve(created);
        },
        createDnsRecord: unused,
        deleteCustomHostname: ({ id }) => (fail.delete ? Promise.reject(fail.delete) : Promise.resolve(hostnames.delete(id))),
        deleteDnsRecord: unused,
        exportD1Database: unused,
        findCustomHostname: ({ hostname }) => Promise.resolve([...hostnames.values()].find((candidate) => candidate.hostname === hostname) ?? null),
        getCustomHostname: ({ id }) => Promise.resolve(hostnames.get(id) ?? null),
        listDnsRecords: unused,
        listDnsRecordsUnder: unused,
    };

    return { api, fail, hostnames, zone: { api, zoneId } };
};

export default memoryHostnameZone;
