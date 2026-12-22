import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { FileMemoryStore } from "@future-agi/omega-memory";
import { resolveConfig, WORKSPACE_ID } from "../src/config.js";
import { buildTirionPrompt, defaultTirionRunner, loadProgress, runFixLoop, saveProgress } from "../src/fixer.js";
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

test("buildTirionPrompt covers SonarQube fixes and backlog build tasks", () => {
  const config = { sonarProjectKey: "proj" };
  const fixPrompt = buildTirionPrompt(
    {
      key: "S1",
      rule: "javascript:S1481",
      severity: "MAJOR",
      type: "CODE_SMELL",
      file: "src/app.js",
      line: 3,
      message: "Unused variable"
    },
    config
  );
  assert.match(fixPrompt, /Issue key: S1/);
  assert.match(fixPrompt, /Line: 3/);
  assert.match(fixPrompt, /unit tests covering the changed lines/i);
  assert.match(fixPrompt, /Do not commit, push, or create branches/);

  const buildPrompt = buildTirionPrompt(
    {
      key: "BUILD-9",
      type: "BUILD_TASK",
      file: "src/feature.js",
      message: "Add feature",
      description: "Implement it carefully",
      acceptanceCriteria: ["Tests pass", "No regressions"]
    },
    config
  );
  assert.match(buildPrompt, /Task key: BUILD-9/);
  assert.match(buildPrompt, /Project: proj/);
  assert.match(buildPrompt, /File: src\/feature\.js/);
  assert.match(buildPrompt, /Title: Add feature/);
  assert.match(buildPrompt, /Description: Implement it carefully/);
  assert.match(buildPrompt, /Acceptance criteria:/);
  assert.match(buildPrompt, /- Tests pass/);
  assert.match(buildPrompt, /unit tests covering the implementation/i);
  assert.match(buildPrompt, /local tests, build, and the SonarQube quality gate pass/i);
  assert.match(buildPrompt, /Do not commit, push, or create branches/);

  const minimalPrompt = buildTirionPrompt(
    { key: "BUILD-10", type: "BUILD_TASK", file: "src/min.js", message: "Minimal" },
    config
  );
  assert.doesNotMatch(minimalPrompt, /Description:/);
  assert.doesNotMatch(minimalPrompt, /Acceptance criteria:/);
});

test("cross-shift BUILD_TASK completion skips rebuilds and captures new-file diffs", async (t) => {
  const workspace = createTempWorkspace(t);
  const backlogPath = join(workspace.root, "backlog.json");
  writeFileSync(
    backlogPath,
    JSON.stringify([
      {
        key: "BUILD-1",
        file: "src/new-feature.js",
        title: "Build the feature",
        description: "Create the new feature module",
        acceptanceCriteria: ["Unit tests pass"]
      }
    ]),
    "utf8"
  );
  const config = resolveConfig({ workspaceRoot: workspace.root, backlogFile: backlogPath });
  const memory = createAuditMemory(workspace.stateDir);
  const fullTriage = await buildTriageResult(config, { workspaceRoot: workspace.root });
  const buildTask = fullTriage.safeIssues.find((issue) => issue.type === "BUILD_TASK");
  const triage = { ...fullTriage, safeIssues: [buildTask], issues: [buildTask] };
  let seenPrompt = "";

  const shift1 = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "build-shift-1",
    triage,
    memory,
    ...fakeFixOptions({
      tirionRunner: async ({ workspaceRoot: root, issue, prompt }) => {
        seenPrompt = prompt;
        writeFileSync(join(root, issue.file), "export function builtFeature() {\n  return 42;\n}\n", "utf8");
        return { ok: true, exitCode: 0, stdout: "built", stderr: "", timedOut: false };
      }
    })
  });

  assert.equal(shift1.fixed.length, 1);
  assert.equal(shift1.fixed[0].key, "BUILD-1");
  assert.match(seenPrompt, /Task key: BUILD-1/);
  assert.match(shift1.fixed[0].diff, /\+\+\+ b\/src\/new-feature\.js/);
  assert.match(shift1.fixed[0].diff, /\+export function builtFeature/);
  const prior = await memory.findPriorCompletion({ issueKey: "BUILD-1", excludeRunId: "build-shift-2" });
  assert.equal(prior.runId, "build-shift-1");
  assert.ok(prior.recordedAt);
  assert.equal(await memory.findPriorCompletion({ issueKey: "BUILD-1", excludeRunId: "build-shift-1" }), null);
  assert.equal(await memory.findPriorCompletion({ issueKey: "UNKNOWN", excludeRunId: "build-shift-1" }), null);
  await memory.saveIssueOutcome({
    runId: "rejected-run",
    issue: { key: "BUILD-REJECTED", rule: "night-shift:build-task", file: "src/x.js" },
    status: "rejected",
    fileSha256: "hash"
  });
  assert.equal(await memory.findPriorCompletion({ issueKey: "BUILD-REJECTED", excludeRunId: "other" }), null);

  let tirionCalls = 0;
  const shift2 = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "build-shift-2",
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
  assert.equal(shift2.memorySkipped[0].priorRunId, "build-shift-1");
  assert.equal(shift2.memorySkipped[0].reason, "Previously completed in shift build-shift-1.");
  assert.equal(loadProgress(config, "build-shift-2").issues["BUILD-1"].status, "memory_skipped");
});

test("cross-shift Omega memory persists rejected new-file BUILD_TASKs and skips them as memory_skipped", async (t) => {
  const workspace = createTempWorkspace(t);
  const backlogPath = join(workspace.root, "backlog.json");
  writeFileSync(
    backlogPath,
    JSON.stringify([
      {
        key: "BUILD-REJECT-NEW",
        file: "src/doomed-feature.js",
        title: "Build a doomed feature",
        description: "This task fails the gate before the file exists",
        acceptanceCriteria: ["Unit tests pass"]
      }
    ]),
    "utf8"
  );
  const config = resolveConfig({ workspaceRoot: workspace.root, backlogFile: backlogPath });
  const memory = createAuditMemory(workspace.stateDir);
  const fullTriage = await buildTriageResult(config, { workspaceRoot: workspace.root });
  const buildTask = fullTriage.safeIssues.find((issue) => issue.type === "BUILD_TASK");
  const triage = { ...fullTriage, safeIssues: [buildTask], issues: [buildTask] };

  const shift1 = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "reject-shift-1",
    triage,
    memory,
    ...fakeFixOptions({ gatePass: false })
  });
  assert.equal(shift1.rejected.length, 1);
  assert.equal(shift1.rejected[0].key, "BUILD-REJECT-NEW");
  assert.ok(!existsSync(join(workspace.root, "src", "doomed-feature.js")));

  const store = new FileMemoryStore(join(workspace.stateDir, "memory.json"));
  const records = await store.list("workspace", { workspaceId: WORKSPACE_ID });
  const outcome = records.find(
    (record) => record.tags.includes("issue:BUILD-REJECT-NEW") && record.metadata?.status === "rejected"
  );
  assert.equal(outcome.metadata.fileSha256, "missing");

  let tirionCalls = 0;
  const shift2 = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "reject-shift-2",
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
  assert.equal(shift2.memorySkipped[0].key, "BUILD-REJECT-NEW");
  assert.equal(shift2.memorySkipped[0].priorRunId, "reject-shift-1");
  assert.equal(shift2.memorySkipped[0].fileSha256, "missing");
  assert.equal(loadProgress(config, "reject-shift-2").issues["BUILD-REJECT-NEW"].status, "memory_skipped");
});

test("runFixLoop persists a created marker when a build task produces no file", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const memory = createAuditMemory(workspace.stateDir);
  const task = {
    key: "BUILD-NOFILE",
    rule: "night-shift:build-task",
    severity: "MAJOR",
    type: "BUILD_TASK",
    file: "src/ghost.js",
    line: null,
    message: "No output file",
    safe: true
  };
  const triage = { safeIssues: [task], issues: [task], humanAttention: [] };

  const result = await runFixLoop({
    config,
    workspaceRoot: workspace.root,
    runId: "build-nofile",
    triage,
    memory,
    ...fakeFixOptions({
      tirionRunner: async () => ({ ok: true, exitCode: 0, stdout: "noop", stderr: "", timedOut: false })
    })
  });
  assert.equal(result.fixed.length, 1);
  assert.equal(result.fixed[0].diff, null);
  const store = new FileMemoryStore(join(workspace.stateDir, "memory.json"));
  const records = await store.list("workspace", { workspaceId: WORKSPACE_ID });
  const outcome = records.find(
    (record) => record.tags.includes("issue:BUILD-NOFILE") && record.metadata?.status === "fixed"
  );
  assert.equal(outcome.metadata.fileSha256, "created");
});
