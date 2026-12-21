import createSqliteExec from "./_helpers/node-sqlite";
import runAlertOutboxScenarios from "./_scenarios/alert-outbox";

runAlertOutboxScenarios(createSqliteExec);
