import type { LunoraAuth } from "./create-auth";

type Adapter = Pick<Awaited<LunoraAuth["$context"]>["adapter"], "count" | "findMany">;

/** Every row a query matches. better-auth's `findMany` returns only the first 100 when no limit is given, so the count sets it. */
const findAll = async <T>(adapter: Adapter, query: Omit<Parameters<Adapter["findMany"]>[0], "limit">): Promise<T[]> => {
    const limit = await adapter.count({ model: query.model, where: query.where });

    return limit > 0 ? adapter.findMany<T>({ ...query, limit }) : [];
};

export default findAll;
