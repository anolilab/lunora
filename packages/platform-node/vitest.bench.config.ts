import { getBenchConfig } from "../../tools/get-bench-config";
import driverAliases from "./__tests__/helpers/driver-aliases";

export default getBenchConfig({ resolve: { alias: driverAliases } });
