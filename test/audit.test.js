import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { auditPaths, runAudit } from "../src/audit.js";
import { createAuditModel } from "../src/agents.js";
import { resolveConfig } from "../src/config.js";
import { readJsonLines } from "../src/logging.js";
import { createTempWorkspace, fakeFixOptions } from "./helpers.js";

test("runAudit runs triage and fixer in sample mode and saves report, memory, and timestamped events", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const model = createAuditModel({ env: {} });

  const result = await runAudit({ config, runId: "audit-test", model, fixOptions: fakeFixOptions() });

  assert.equal(result.status, "succeeded");
  assert.equal(result.runId, "audit-test");
  assert.ok(existsSync(result.reportPath));
  assert.ok(existsSync(result.newspaperPath));
  assert.ok(existsSync(join(workspace.runsDir, "latest-report.md")));
  assert.ok(existsSync(join(workspace.runsDir, "latest-newspaper.html")));
  assert.ok(existsSync(join(workspace.runsDir, "latest-digest.json")));

  const report = readFileSync(result.reportPath, "utf8");
  assert.match(report, /# Morning SonarQube Fix Report/);
  assert.match(report, /\*\*Sample mode:\*\* no SonarQube token configured/);
  assert.match(report, /Fixed: 1; rejected: 0; needs human attention: 2; ranked issues: 3/);
  assert.match(report, /```diff/);
  assert.match(report, /SAMPLE-SAFE-1/);
  assert.match(report, /SAMPLE-SEC-1/);
  assert.doesNotMatch(report, /Sample mode: Sample mode:/);

  const events = readJsonLines(auditPaths(config, "audit-test").eventsFile);
  assert.ok(events.length > 0);
  for (const event of events) {
    assert.ok(!Number.isNaN(Date.parse(event.timestamp)), `invalid timestamp: ${event.timestamp}`);
    assert.equal(event.runId, "audit-test");
  }
  assert.ok(events.some((event) => event.kind === "workflow.step.finished" && event.nodeId === "triage"));
  assert.ok(events.some((event) => event.kind === "workflow.step.finished" && event.nodeId === "fixer"));
  assert.ok(events.some((event) => event.kind === "workflow.step.finished" && event.nodeId === "reporter"));
  assert.ok(events.some((event) => event.kind === "triage.handoff.loaded" && event.source === "omega-memory"));
  assert.ok(events.some((event) => event.kind === "handover.rendered"));
  assert.ok(events.some((event) => event.kind === "workflow.checkpointed"));
  assert.ok(events.some((event) => event.kind === "triage.fetched" && event.mode === "sample"));
  assert.ok(events.some((event) => event.kind === "issue.classified" && event.issueKey === "SAMPLE-SAFE-1"));
  assert.ok(events.some((event) => event.kind === "issue.kept" && event.issueKey === "SAMPLE-SAFE-1"));

  const requestAgents = new Set(model.requests.map((request) => request.agent?.id));
  assert.ok(requestAgents.has("triage"));
  assert.ok(requestAgents.has("fixer"));
  assert.ok(requestAgents.has("reporter"));
  assert.ok(model.calls >= 7);

  assert.ok(existsSync(join(workspace.stateDir, "memory.json")));
  assert.ok(existsSync(auditPaths(config, "audit-test").checkpointFile));
});

test("runAudit rejects path-traversal run ids", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const model = createAuditModel({ env: {} });

  await assert.rejects(() => runAudit({ config, runId: "../escape", model }), /Invalid run id/);
});
