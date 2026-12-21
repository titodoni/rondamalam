import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { FileMemoryStore } from "@future-agi/omega-memory";
import { auditPaths, resumeAudit } from "../src/audit.js";
import { createAuditModel } from "../src/agents.js";
import { resolveConfig, WORKSPACE_ID } from "../src/config.js";
import { readJsonLines } from "../src/logging.js";
import { createTempWorkspace, fakeFixOptions } from "./helpers.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
const crashChild = join(currentDir, "fixtures", "crash-child.js");

test("a crashed run resumes from the triage checkpoint without rerunning triage", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const runId = "crash-test";
  const paths = auditPaths(config, runId);

  const crash = spawnSync(
    process.execPath,
    [crashChild, workspace.root, workspace.runsDir, workspace.stateDir, workspace.scheduleFile, runId],
    { encoding: "utf8", timeout: 30000 }
  );
  assert.equal(crash.signal, "SIGKILL", `child did not crash as expected: ${crash.stderr}`);

  const saved = JSON.parse(readFileSync(paths.checkpointFile, "utf8"));
  assert.ok(saved.checkpoint.completedNodeIds.includes("triage"));
  assert.ok(saved.checkpoint.nextNodeIds.includes("fixer"));
  assert.equal(existsSync(paths.reportFile), false);

  const result = await resumeAudit({
    config,
    runId,
    model: createAuditModel({ env: {} }),
    fixOptions: fakeFixOptions()
  });
  assert.equal(result.status, "succeeded");
  assert.ok(existsSync(result.reportPath));

  const events = readJsonLines(paths.eventsFile);
  const triageStarts = events.filter((event) => event.kind === "workflow.step.started" && event.nodeId === "triage");
  const fixerStarts = events.filter((event) => event.kind === "workflow.step.started" && event.nodeId === "fixer");
  assert.equal(triageStarts.length, 1);
  assert.equal(fixerStarts.length, 1);
  for (const event of events) {
    assert.ok(!Number.isNaN(Date.parse(event.timestamp)));
  }

  const store = new FileMemoryStore(join(workspace.stateDir, "memory.json"));
  const records = await store.list("workspace", { workspaceId: WORKSPACE_ID });
  const triageRecords = records.filter((record) => record.tags.includes("triage") && record.content.includes(runId));
  assert.equal(triageRecords.length, 1);
  const report = readFileSync(result.reportPath, "utf8");
  assert.match(report, /# Morning SonarQube Fix Report/);
  assert.match(report, /Sample mode/);
  assert.match(report, /\*\*Crash recovery:\*\* Resumed 1 time\(s\)/);
  const newspaper = readFileSync(result.newspaperPath, "utf8");
  assert.match(newspaper, /PRESS INTERRUPTION &amp; RESUME/);
});
