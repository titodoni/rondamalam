import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { resolveConfig } from "../src/config.js";
import { defaultTirionRunner, loadProgress, runFixLoop, saveProgress } from "../src/fixer.js";
import { createAuditMemory } from "../src/memory.js";
import { createSnapshot } from "../src/snapshot.js";
import { buildTriageResult } from "../src/sonar.js";
import { createTempWorkspace, fakeFixOptions } from "./helpers.js";

async function sampleTriage(workspace, config) {
  return buildTriageResult(config, { workspaceRoot: workspace.root });
}

test("runFixLoop keeps a passing change and skips it on a repeated run", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const triage = await sampleTriage(workspace, config);
  const events = [];
  const target = join(workspace.root, "samples", "sample-target.js");

  const result = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "fix-pass",
    triage,
    logEvent: (event) => events.push(event),
    ...fakeFixOptions()
  });

  assert.equal(result.mode, "sample");
  assert.equal(result.fixed.length, 1);
  assert.equal(result.fixed[0].key, "SAMPLE-SAFE-1");
  assert.equal(result.rejected.length, 0);
  assert.equal(result.humanAttention.length, 2);
  assert.doesNotMatch(readFileSync(target, "utf8"), /unusedValue/);
  assert.equal(loadProgress(config, "fix-pass").issues["SAMPLE-SAFE-1"].status, "fixed");
  assert.ok(events.some((event) => event.kind === "issue.kept"));

  let tirionCalls = 0;
  const repeated = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "fix-pass",
    triage,
    ...fakeFixOptions({
      tirionRunner: async () => {
        tirionCalls += 1;
        return { ok: true, exitCode: 0, stdout: "", stderr: "", timedOut: false };
      }
    })
  });
  assert.equal(tirionCalls, 0);
  assert.equal(repeated.fixed.length, 1);
});

test("runFixLoop reverts a change when the quality gate fails", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const triage = await sampleTriage(workspace, config);
  const target = join(workspace.root, "samples", "sample-target.js");
  const original = readFileSync(target, "utf8");

  const result = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "fix-gate-fail",
    triage,
    ...fakeFixOptions({ gatePass: false })
  });

  assert.equal(result.fixed.length, 0);
  assert.equal(result.rejected.length, 1);
  assert.equal(result.rejected[0].key, "SAMPLE-SAFE-1");
  assert.equal(result.rejected[0].reverted, true);
  assert.match(result.rejected[0].reason, /simulated gate failure/);
  assert.equal(readFileSync(target, "utf8"), original);
  assert.equal(loadProgress(config, "fix-gate-fail").issues["SAMPLE-SAFE-1"].status, "rejected");
});

test("runFixLoop reverts a change when Tirion fails and surfaces triage errors", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const triage = await sampleTriage(workspace, config);
  const target = join(workspace.root, "samples", "sample-target.js");
  const original = readFileSync(target, "utf8");

  const result = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "fix-tirion-fail",
    triage: { ...triage, error: "HTTP 401 Unauthorized" },
    ...fakeFixOptions({
      tirionRunner: async () => ({ ok: false, exitCode: 1, stdout: "", stderr: "failed", timedOut: false })
    })
  });

  assert.equal(result.rejected.length, 1);
  assert.equal(result.rejected[0].reverted, true);
  assert.match(result.rejected[0].reason, /Tirion exited with code 1/);
  assert.equal(readFileSync(target, "utf8"), original);
  assert.ok(result.humanAttention.some((issue) => issue.key === "SONAR-TRIAGE"));
  assert.ok(existsSync(join(workspace.stateDir, "progress", "fix-tirion-fail.json")));
});

test("runFixLoop clears SONAR_TOKEN for local checks so tests stay in sample mode", async (t) => {
  const workspace = createTempWorkspace(t);
  const sampleConfig = resolveConfig(workspace);
  const liveConfig = resolveConfig({
    ...workspace,
    env: { ...workspace.env, SONAR_TOKEN: "live-token" }
  });
  const triage = await sampleTriage(workspace, sampleConfig);
  let seenEnv;

  const result = await runFixLoop({
    config: liveConfig,
    workspaceRoot: workspace.root,
    runId: "fix-local-env",
    triage,
    ...fakeFixOptions({
      localCheckRunner: async ({ env }) => {
        seenEnv = env;
        return { ok: true, exitCode: 0, timedOut: false, stdout: "ok", stderr: "" };
      }
    })
  });

  assert.equal(result.fixed.length, 1);
  assert.equal(seenEnv.SONAR_TOKEN, "");
});

test("cross-shift Omega memory skips unchanged rejected files until file contents change", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const memory = createAuditMemory(workspace.stateDir);
  const triage = await sampleTriage(workspace, config);
  const target = join(workspace.root, "samples", "sample-target.js");

  const shift1 = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "shift-1",
    triage,
    memory,
    ...fakeFixOptions({ gatePass: false })
  });
  assert.equal(shift1.rejected.length, 1);

  let tirionCalls = 0;
  const shift2 = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "shift-2",
    triage,
    memory,
    ...fakeFixOptions({
      tirionRunner: async () => {
        tirionCalls += 1;
        return { ok: true, exitCode: 0, stdout: "", stderr: "", timedOut: false };
      }
    })
  });
  assert.equal(tirionCalls, 0);
  assert.equal(shift2.memorySkipped.length, 1);
  assert.equal(shift2.memorySkipped[0].priorRunId, "shift-1");

  writeFileSync(
    target,
    "export function sampleTarget(value) {\n  const unusedValue = value;\n  return value ?? null;\n}\n",
    "utf8"
  );
  const shift3 = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "shift-3",
    triage,
    memory,
    ...fakeFixOptions()
  });
  assert.equal(shift3.memorySkipped.length, 0);
  assert.equal(shift3.fixed.length, 1);
  assert.match(shift3.fixed[0].diff, /-  const unusedValue = value;/);
});

test("runFixLoop recovers interrupted in_progress snapshots and defaultTirionRunner writes logs", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig({
    ...workspace,
    tirionCommand: process.execPath
  });
  const triage = await sampleTriage(workspace, config);
  const target = join(workspace.root, "samples", "sample-target.js");
  const original = readFileSync(target, "utf8");
  const backupDir = join(workspace.stateDir, "backups", "interrupted-run", "SAMPLE-SAFE-1");
  createSnapshot({ workspaceRoot: workspace.root, backupDir });
  writeFileSync(target, "corrupted partial edit\n", "utf8");

  saveProgress(config, "interrupted-run", {
    issues: {
      "SAMPLE-SAFE-1": {
        key: "SAMPLE-SAFE-1",
        status: "in_progress",
        snapshotDir: backupDir
      }
    }
  });

  const events = [];
  const recovered = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "interrupted-run",
    triage,
    logEvent: (event) => events.push(event),
    ...fakeFixOptions({ gatePass: false })
  });
  assert.ok(events.some((event) => event.kind === "issue.recovered"));
  assert.equal(recovered.rejected.length, 1);
  assert.equal(readFileSync(target, "utf8"), original);

  const runnerConfig = resolveConfig({
    ...workspace,
    tirionCommand: "/nonexistent-tirion-binary-test"
  });
  const runnerRes = await defaultTirionRunner({
    config: runnerConfig,
    workspaceRoot: workspace.root,
    runId: "runner-log-test",
    issue: { key: "SAMPLE-SAFE-1" },
    prompt: "fix issue"
  });
  assert.equal(runnerRes.ok, false);
  assert.ok(existsSync(runnerRes.logPath));
});
