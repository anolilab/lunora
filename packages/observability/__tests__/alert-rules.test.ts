import createSqliteExec from "./_helpers/node-sqlite";
import runAlertRulesScenarios from "./_scenarios/alert-rules";

runAlertRulesScenarios(createSqliteExec);
