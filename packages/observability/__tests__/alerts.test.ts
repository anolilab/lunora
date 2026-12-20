import createSqliteExec from "./_helpers/node-sqlite";
import runAlertsScenarios from "./_scenarios/alerts";

runAlertsScenarios(createSqliteExec);
