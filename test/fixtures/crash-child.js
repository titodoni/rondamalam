import { runAudit } from "../../src/audit.js";
import { createAuditModel } from "../../src/agents.js";
import { resolveConfig } from "../../src/config.js";
import { fakeFixOptions } from "../helpers.js";

const [workspaceRoot, runsDir, stateDir, scheduleFile, runId] = process.argv.slice(2);
const config = resolveConfig({ workspaceRoot, runsDir, stateDir, scheduleFile });

await runAudit({
  config,
  runId,
  model: createAuditModel({ env: {} }),
  fixOptions: fakeFixOptions(),
  onEvent: (event) => {
    if (event.kind === "workflow.checkpointed" && event.checkpoint?.completedNodeIds?.includes("triage")) {
      process.kill(process.pid, "SIGKILL");
    }
  }
});
