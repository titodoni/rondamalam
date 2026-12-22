import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { resolveConfig } from "../src/config.js";
import {
  buildTriageResult,
  classifyIssue,
  fetchTriageIssues,
  loadBacklogTasks,
  normalizeIssue,
  rankIssues,
  SAMPLE_MODE_NOTICE,
  triageIssues
} from "../src/sonar.js";
import { sonarUrl } from "../src/sonar-url.js";
import { createTempWorkspace } from "./helpers.js";

test("normalizeIssue derives file paths and line numbers from SonarQube payloads", () => {
  const fromComponent = normalizeIssue(
    {
      key: "AX-1",
      rule: "javascript:S1481",
      severity: "major",
      type: "code_smell",
      component: "proj:samples/sample-target.js",
      textRange: { startLine: 2 },
      message: "Remove unused variable"
    },
    "proj"
  );
  assert.equal(fromComponent.file, "samples/sample-target.js");
  assert.equal(fromComponent.line, 2);
  assert.equal(fromComponent.severity, "MAJOR");
  assert.equal(fromComponent.type, "CODE_SMELL");

  const fromFile = normalizeIssue({ key: "AX-2", file: "src/app.js", line: "7" }, "proj");
  assert.equal(fromFile.file, "src/app.js");
  assert.equal(fromFile.line, 7);
});

test("fetchTriageIssues falls back to bundled samples only when no token is configured", async (t) => {
  const workspace = createTempWorkspace(t);
  const sampleConfig = resolveConfig(workspace);
  const sample = await fetchTriageIssues(sampleConfig);
  assert.equal(sample.mode, "sample");
  assert.equal(sample.source, "sample");
  assert.equal(sample.tokenConfigured, false);
  assert.equal(sample.notice, SAMPLE_MODE_NOTICE);
  assert.equal(sample.issues.length, 3);
  assert.equal(sample.error, null);

  const liveConfig = resolveConfig({ workspaceRoot: workspace.root, env: { SONAR_TOKEN: "token" } });
  const failed = await fetchTriageIssues(liveConfig, {
    fetchImpl: async () => ({ ok: false, status: 500, statusText: "Server Error" })
  });
  assert.equal(failed.mode, "live");
  assert.equal(failed.source, "sonar");
  assert.equal(failed.issues.length, 0);
  assert.match(failed.error, /HTTP 500/);
});

test("fetchTriageIssues fetches live SonarQube issues with the configured token", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig({
    workspaceRoot: workspace.root,
    env: {
      SONAR_TOKEN: "secret-token",
      SONAR_HOST_URL: "https://sonar.example/",
      SONAR_PROJECT_KEY: "proj",
      SONAR_ORGANIZATION: "org"
    }
  });
  let seenUrl;
  let seenOptions;
  const result = await fetchTriageIssues(config, {
    fetchImpl: async (url, options) => {
      seenUrl = url;
      seenOptions = options;
      return {
        ok: true,
        json: async () => ({
          issues: [
            {
              key: "LIVE-1",
              rule: "javascript:S1481",
              severity: "MAJOR",
              type: "CODE_SMELL",
              component: "proj:samples/sample-target.js",
              line: 2,
              message: "Unused variable"
            }
          ],
          paging: { total: 1, page: 1, pageSize: 500 }
        })
      };
    }
  });

  assert.equal(result.mode, "live");
  assert.equal(result.source, "sonar");
  assert.equal(result.error, null);
  assert.equal(result.issues.length, 1);
  assert.equal(result.issues[0].file, "samples/sample-target.js");
  assert.equal(seenUrl.origin, "https://sonar.example");
  assert.equal(seenUrl.pathname, "/api/issues/search");
  assert.equal(seenUrl.searchParams.get("componentKeys"), "proj");
  assert.equal(seenUrl.searchParams.get("organization"), "org");
  assert.equal(seenUrl.searchParams.get("resolved"), "false");
  assert.equal(seenOptions.headers.Authorization, "Bearer secret-token");
});

test("rankIssues orders by severity and classifyIssue blocks unsafe issues", (t) => {
  const workspace = createTempWorkspace(t);
  const ranked = rankIssues([
    { key: "B", rule: "r", severity: "MINOR", type: "CODE_SMELL", file: "b.js", line: 1 },
    { key: "A", rule: "r", severity: "BLOCKER", type: "VULNERABILITY", file: "a.js", line: 1 },
    { key: "C", rule: "r", severity: "MAJOR", type: "CODE_SMELL", file: "c.js", line: 2 },
    { key: "D", rule: "r", severity: "MAJOR", type: "CODE_SMELL", file: "c.js", line: 1 }
  ]);
  assert.deepEqual(
    ranked.map((issue) => issue.key),
    ["A", "D", "C", "B"]
  );
  assert.deepEqual(
    ranked.map((issue) => issue.rank),
    [1, 2, 3, 4]
  );

  const safeIssue = {
    key: "SAFE",
    rule: "javascript:S1481",
    severity: "MAJOR",
    type: "CODE_SMELL",
    file: join("samples", "sample-target.js"),
    line: 2
  };
  assert.equal(classifyIssue(safeIssue, { workspaceRoot: workspace.root }).safe, true);
  assert.match(
    classifyIssue({ ...safeIssue, type: "VULNERABILITY" }, { workspaceRoot: workspace.root }).unsafeReason,
    /Security/
  );
  assert.match(
    classifyIssue({ ...safeIssue, rule: "javascript:S2077" }, { workspaceRoot: workspace.root }).unsafeReason,
    /denylist/
  );
  assert.match(
    classifyIssue({ ...safeIssue, file: "missing.js" }, { workspaceRoot: workspace.root }).unsafeReason,
    /not found/
  );
  assert.match(
    classifyIssue({ ...safeIssue, file: "../outside.js" }, { workspaceRoot: workspace.root }).unsafeReason,
    /outside the workspace/
  );
  assert.match(
    classifyIssue({ ...safeIssue, line: null }, { workspaceRoot: workspace.root }).unsafeReason,
    /line number/
  );

  const triaged = triageIssues({
    issues: [safeIssue, { ...safeIssue, key: "VULN", type: "VULNERABILITY" }],
    workspaceRoot: workspace.root
  });
  assert.equal(triaged.safeIssues.length, 1);
  assert.equal(triaged.humanAttention.length, 1);
  assert.equal(triaged.humanAttention[0].key, "VULN");
});

test("buildTriageResult includes fetched timestamp and ranked safe issues", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  const result = await buildTriageResult(config, { workspaceRoot: workspace.root });
  assert.equal(result.mode, "sample");
  assert.ok(result.fetchedAt);
  assert.equal(result.issues[0].key, "SAMPLE-SEC-1");
  assert.equal(result.issues[0].rank, 1);
  assert.equal(result.safeIssues.length, 1);
  assert.equal(result.safeIssues[0].key, "SAMPLE-SAFE-1");
  assert.equal(result.humanAttention.length, 2);
});

test("loadBacklogTasks filters completed tasks and normalizes build tasks", (t) => {
  const workspace = createTempWorkspace(t);
  assert.deepEqual(loadBacklogTasks(null), []);
  assert.deepEqual(loadBacklogTasks(join(workspace.root, "missing-backlog.json")), []);

  const invalidPath = join(workspace.root, "invalid-backlog.json");
  writeFileSync(invalidPath, "{not json", "utf8");
  assert.deepEqual(loadBacklogTasks(invalidPath), []);

  const objectPath = join(workspace.root, "object-backlog.json");
  writeFileSync(objectPath, JSON.stringify({ key: "not-an-array" }), "utf8");
  assert.deepEqual(loadBacklogTasks(objectPath), []);

  const backlogPath = join(workspace.root, "backlog.json");
  writeFileSync(
    backlogPath,
    JSON.stringify([
      {
        key: "BUILD-1",
        rule: "custom:rule",
        severity: "minor",
        file: "src/new-feature.js",
        title: "Build feature",
        description: "Implement the feature",
        acceptanceCriteria: ["Tests pass", "Coverage high"],
        status: "open"
      },
      { id: "BUILD-2", status: "in-progress" },
      { key: "BUILD-3", status: "DONE" },
      { key: "BUILD-4", status: "completed" },
      null
    ]),
    "utf8"
  );
  const tasks = loadBacklogTasks(backlogPath);
  assert.equal(tasks.length, 2);
  assert.deepEqual(tasks[0], {
    key: "BUILD-1",
    rule: "custom:rule",
    severity: "MINOR",
    type: "BUILD_TASK",
    component: null,
    file: "src/new-feature.js",
    line: null,
    message: "Build feature",
    description: "Implement the feature",
    acceptanceCriteria: ["Tests pass", "Coverage high"],
    status: "OPEN"
  });
  assert.deepEqual(tasks[1], {
    key: "BUILD-2",
    rule: "night-shift:build-task",
    severity: "MAJOR",
    type: "BUILD_TASK",
    component: null,
    file: null,
    line: null,
    message: "",
    description: "",
    acceptanceCriteria: [],
    status: "IN-PROGRESS"
  });
});

test("classifyIssue accepts BUILD_TASK files that exist or will be created and rejects escapes", (t) => {
  const workspace = createTempWorkspace(t);
  const existing = { key: "B1", rule: "night-shift:build-task", severity: "MAJOR", type: "BUILD_TASK", file: "src/app.js", line: null };
  const newFile = { ...existing, key: "B2", file: "src/brand-new.js" };
  assert.equal(classifyIssue(existing, { workspaceRoot: workspace.root }).safe, true);
  assert.equal(classifyIssue(newFile, { workspaceRoot: workspace.root }).safe, true);
  assert.match(
    classifyIssue({ ...newFile, file: "../outside.js" }, { workspaceRoot: workspace.root }).unsafeReason,
    /outside the workspace/
  );
  assert.match(
    classifyIssue({ ...newFile, file: join(workspace.root, "src", "app.js") }, { workspaceRoot: workspace.root }).unsafeReason,
    /outside the workspace/
  );
  assert.match(
    classifyIssue({ ...newFile, file: "   " }, { workspaceRoot: workspace.root }).unsafeReason,
    /no local file path/
  );
});

test("resolveConfig and buildTriageResult include configured backlog tasks", async (t) => {
  const workspace = createTempWorkspace(t);
  const backlogPath = join(workspace.root, "backlog.json");
  writeFileSync(
    backlogPath,
    JSON.stringify([{ key: "BUILD-TRIAGE-1", file: "src/new-feature.js", title: "Build new feature" }]),
    "utf8"
  );
  assert.equal(resolveConfig({ workspaceRoot: workspace.root, env: {} }).backlogFile, null);
  assert.equal(
    resolveConfig({ workspaceRoot: workspace.root, env: { NIGHT_SHIFT_BACKLOG_FILE: "backlog.json" } }).backlogFile,
    backlogPath
  );
  assert.equal(
    resolveConfig({ workspaceRoot: workspace.root, env: { NIGHT_SHIFT_BACKLOG_FILE: "ignored.json" }, backlogFile: "backlog.json" })
      .backlogFile,
    backlogPath
  );

  const config = resolveConfig({ workspaceRoot: workspace.root, env: { NIGHT_SHIFT_BACKLOG_FILE: "backlog.json" } });
  const result = await buildTriageResult(config, { workspaceRoot: workspace.root });
  const buildTask = result.issues.find((issue) => issue.key === "BUILD-TRIAGE-1");
  assert.ok(buildTask);
  assert.equal(buildTask.type, "BUILD_TASK");
  assert.equal(buildTask.safe, true);
  assert.ok(result.safeIssues.some((issue) => issue.key === "BUILD-TRIAGE-1"));
});

test("sonarUrl trims trailing slashes and omits empty query values", () => {
  const url = sonarUrl({ sonarHostUrl: "https://sonar.example///" }, "/api/issues/search", {
    project: "p",
    empty: "",
    missing: undefined,
    nullish: null
  });
  assert.equal(url.toString(), "https://sonar.example/api/issues/search?project=p");
});
