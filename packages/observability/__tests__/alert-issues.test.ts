import createSqliteExec from "./_helpers/node-sqlite";
import runAlertIssueScenarios from "./_scenarios/alert-issues";

runAlertIssueScenarios(createSqliteExec);
