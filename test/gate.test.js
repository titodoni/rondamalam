import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { resolveConfig } from "../src/config.js";
import { checkQualityGate, isSampleMode } from "../src/gate.js";
import { createTempWorkspace } from "./helpers.js";

function liveConfig(workspace, overrides = {}) {
  return resolveConfig({
    workspaceRoot: workspace.root,
    env: {
      SONAR_TOKEN: "token",
      SONAR_HOST_URL: "https://sonar.example",
      SONAR_PROJECT_KEY: "proj",
      SONAR_ORGANIZATION: "org",
      SONAR_GATE_POLL_MS: "1",
      SONAR_GATE_TIMEOUT_MS: "50",
      ...overrides
    }
  });
}

function jsonResponse(body) {
  return { ok: true, status: 200, json: async () => body };
}

test("sample mode uses local checks as the quality gate proxy", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  assert.equal(isSampleMode(config), true);

  const passed = await checkQualityGate({
    config,
    workspaceRoot: workspace.root,
    runId: "gate-sample",
    issue: { key: "SAMPLE-SAFE-1" },
    localCheckPassed: true
  });
  assert.equal(passed.passed, true);
  assert.equal(passed.mode, "sample");
  assert.equal(passed.status, "OK");
  assert.equal(passed.simulated, true);

  const failed = await checkQualityGate({
    config,
    workspaceRoot: workspace.root,
    runId: "gate-sample",
    issue: { key: "SAMPLE-SAFE-1" },
    localCheckPassed: false
  });
  assert.equal(failed.passed, false);
  assert.equal(failed.status, "ERROR");
});

test("live mode runs analysis and passes only after a fresh OK quality gate", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = liveConfig(workspace);
  let analysisCalls = 0;
  let analysisCommandCalls = 0;
  const fetchImpl = async (url) => {
    const path = String(url);
    if (path.includes("/api/project_analyses/search")) {
      analysisCalls += 1;
      return jsonResponse({
        analyses: [
          analysisCalls === 1
            ? { key: "a1", date: "2026-01-01T00:00:00Z" }
            : { key: "a2", date: "2026-01-01T00:01:00Z" }
        ]
      });
    }
    if (path.includes("/api/qualitygates/project_status")) {
      return jsonResponse({ projectStatus: { status: "OK", conditions: [{ metricKey: "coverage", status: "OK" }] } });
    }
    throw new Error(`unexpected url ${path}`);
  };
  const result = await checkQualityGate({
    config,
    workspaceRoot: workspace.root,
    runId: "gate-live",
    issue: { key: "LIVE-1" },
    localCheckPassed: true,
    fetchImpl,
    runCommand: async () => {
      analysisCommandCalls += 1;
      return { ok: true, exitCode: 0, stdout: "analysis ok", stderr: "" };
    },
    sleep: async () => {}
  });

  assert.equal(result.passed, true);
  assert.equal(result.mode, "live");
  assert.equal(result.status, "OK");
  assert.equal(analysisCommandCalls, 1);
  assert.equal(analysisCalls, 2);
  assert.ok(existsSync(join(workspace.runsDir, "gate-live", "sonar-analysis", "LIVE-1.log")));
});

test("live mode rejects when analysis fails or the quality gate is not OK", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = liveConfig(workspace);
  const fetchImpl = async (url) => {
    if (String(url).includes("/api/project_analyses/search")) {
      return jsonResponse({ analyses: [{ key: "a1", date: "2026-01-01T00:00:00Z" }] });
    }
    return jsonResponse({ projectStatus: { status: "ERROR", conditions: [] } });
  };

  const analysisFailed = await checkQualityGate({
    config,
    workspaceRoot: workspace.root,
    runId: "gate-fail",
    issue: { key: "LIVE-1" },
    localCheckPassed: true,
    fetchImpl,
    runCommand: async () => ({ ok: false, exitCode: 2, timedOut: false, stdout: "", stderr: "scan failed" }),
    sleep: async () => {}
  });
  assert.equal(analysisFailed.passed, false);
  assert.equal(analysisFailed.status, "ANALYSIS_FAILED");

  let analysisCalls = 0;
  const gateFailed = await checkQualityGate({
    config,
    workspaceRoot: workspace.root,
    runId: "gate-fail",
    issue: { key: "LIVE-1" },
    localCheckPassed: true,
    fetchImpl: async (url) => {
      if (String(url).includes("/api/project_analyses/search")) {
        analysisCalls += 1;
        return jsonResponse({
          analyses: [analysisCalls === 1 ? { key: "a1", date: "d1" } : { key: "a2", date: "d2" }]
        });
      }
      return jsonResponse({ projectStatus: { status: "ERROR", conditions: [] } });
    },
    runCommand: async () => ({ ok: true, exitCode: 0, stdout: "", stderr: "" }),
    sleep: async () => {}
  });
  assert.equal(gateFailed.passed, false);
  assert.equal(gateFailed.status, "ERROR");

  const skippedLive = await checkQualityGate({
    config,
    workspaceRoot: workspace.root,
    runId: "gate-skip",
    issue: { key: "LIVE-1" },
    localCheckPassed: false
  });
  assert.equal(skippedLive.passed, false);
  assert.equal(skippedLive.status, "SKIPPED");

  const timedOutGate = await checkQualityGate({
    config: liveConfig(workspace, { SONAR_GATE_TIMEOUT_MS: "5" }),
    workspaceRoot: workspace.root,
    runId: "gate-timeout",
    issue: { key: "LIVE-1" },
    localCheckPassed: true,
    fetchImpl: async () => jsonResponse({ analyses: [{ key: "a1", date: "d1" }] }),
    runCommand: async () => ({ ok: true, exitCode: 0, stdout: "", stderr: "" }),
    sleep: async () => new Promise((r) => setTimeout(r, 8))
  });
  assert.equal(timedOutGate.passed, false);
  assert.equal(timedOutGate.status, "TIMEOUT");

  const apiErrGate = await checkQualityGate({
    config,
    workspaceRoot: workspace.root,
    runId: "gate-api-err",
    issue: { key: "LIVE-1" },
    localCheckPassed: true,
    fetchImpl: async () => ({ ok: false, status: 503, statusText: "Unavailable" }),
    runCommand: async () => ({ ok: true, exitCode: 0, stdout: "", stderr: "" })
  });
  assert.equal(apiErrGate.passed, false);
  assert.equal(apiErrGate.status, "ERROR");
});
