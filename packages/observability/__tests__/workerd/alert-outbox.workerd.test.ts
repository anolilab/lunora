import { aroundEach } from "vitest";

import runAlertOutboxScenarios from "../_scenarios/alert-outbox";
import { createWorkerdExec, FRESH_DO_TIMEOUT, inFreshDurableObject } from "./_helpers/do-sqlite";

aroundEach(inFreshDurableObject, FRESH_DO_TIMEOUT);
runAlertOutboxScenarios(createWorkerdExec);
