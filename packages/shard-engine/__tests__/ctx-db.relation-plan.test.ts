import createSqliteExec from "./_helpers/node-sqlite";
import runRelationPlanScenarios from "./_scenarios/ctx-db.relation-plan";

runRelationPlanScenarios(createSqliteExec);
