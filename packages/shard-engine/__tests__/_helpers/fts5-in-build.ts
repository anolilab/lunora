import createSqliteExec from "./node-sqlite";

/** Whether this Node build's `node:sqlite` carries the FTS5 module at all. */
const FTS5_IN_BUILD = ((): boolean => {
    const probe = createSqliteExec();

    try {
        probe.raw(`CREATE VIRTUAL TABLE "__fts5_build_probe__" USING fts5(x)`);

        return true;
    } catch {
        return false;
    } finally {
        probe.close();
    }
})();

export default FTS5_IN_BUILD;
