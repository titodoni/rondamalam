import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMorningNewspaperHtml,
  buildMorningReport,
  buildSoakSummaryMarkdown,
  buildWebhookDigest,
  deliverWebhookDigest,
  escapeHtml,
  formatFailingConditions
} from "../src/report.js";
import { buildUnifiedDiffSnippet } from "../src/snapshot.js";

const SAMPLE_RESULT = {
  runId: "shift-042",
  mode: "live",
  source: "sonar",
  projectKey: "titodoni_rondamalam",
  hostUrl: "https://sonarcloud.io",
  generatedAt: "2026-12-21T10:00:00.000Z",
  fixed: [
    {
      key: "ISS-1",
      rule: "javascript:S8786",
      severity: "MAJOR",
      type: "CODE_SMELL",
      file: "src/config.js",
      line: 31,
      message: "Simplify regex <backtracking>",
      durationMs: 2450,
      gate: { status: "OK", mode: "live", reason: "Fresh SonarCloud gate OK" },
      diff: "--- a/src/config.js\n+++ b/src/config.js\n@@ -30,1 +30,1 @@\n-old\n+new"
    }
  ],
  rejected: [
    {
      key: "ISS-2",
      rule: "javascript:S8786",
      severity: "MAJOR",
      type: "CODE_SMELL",
      file: "src/sonar.js",
      line: 71,
      message: "Duplicated helper introduced",
      reason: "SonarQube quality gate is ERROR.",
      reverted: true,
      gate: {
        status: "ERROR",
        mode: "live",
        conditions: [
          { metricKey: "new_coverage", status: "OK", actualValue: "92.0", errorThreshold: "80" },
          {
            metricKey: "new_duplicated_lines_density",
            status: "ERROR",
            actualValue: "7.5",
            errorThreshold: "3"
          }
        ]
      }
    }
  ],
  memorySkipped: [
    {
      key: "ISS-3",
      rule: "javascript:S3776",
      severity: "CRITICAL",
      type: "CODE_SMELL",
      file: "src/complex.js",
      line: 12,
      message: "Refactor cognitive complexity",
      fileSha256: "abcdef0123456789abcdef",
      priorRunId: "shift-041",
      reason: "Local checks failed with exit code 1."
    }
  ],
  humanAttention: [
    {
      key: "ISS-SEC",
      rule: "javascript:S2077",
      severity: "BLOCKER",
      type: "VULNERABILITY",
      file: "src/db.js",
      line: 9,
      message: "Format SQL safely",
      reason: "Security issue requires human review."
    }
  ],
  issues: [
    {
      rank: 1,
      key: "ISS-SEC",
      severity: "BLOCKER",
      type: "VULNERABILITY",
      safe: false,
      file: "src/db.js",
      line: 9,
      rule: "javascript:S2077",
      message: "Format SQL safely"
    },
    {
      rank: 2,
      key: "ISS-1",
      severity: "MAJOR",
      type: "CODE_SMELL",
      safe: true,
      file: "src/config.js",
      line: 31,
      rule: "javascript:S8786",
      message: "Simplify regex <backtracking>"
    }
  ]
};

test("buildMorningReport renders diffs, failing gate conditions, memory skips, and agent notes", () => {
  const md = buildMorningReport(SAMPLE_RESULT, {
    workspaceRoot: "/repo",
    modelId: "openrouter/openai/gpt-4o-mini",
    agentNote: "All safe regex issues triaged; ISS-2 reverted due to duplication threshold."
  });

  assert.match(md, /\*\*Omega model:\*\* openrouter\/openai\/gpt-4o-mini/);
  assert.match(md, /Fixed: 1; rejected: 1; needs human attention: 1; ranked issues: 2; skipped via memory: 1\./);
  assert.match(md, /```diff\n--- a\/src\/config\.js/);
  assert.match(md, /\(2\.5s\)/);
  assert.match(md, /Failing gate conditions: `new_duplicated_lines_density=7\.5 \(threshold 3\) \[ERROR\]`/);
  assert.match(md, /## Skipped via Cross-Shift Memory/);
  assert.match(md, /abcdef012345/);
  assert.match(md, /## Agent Handover Note/);
});

test("buildMorningNewspaperHtml renders printable broadsheet edition with escaped HTML and print rules", () => {
  const html = buildMorningNewspaperHtml(SAMPLE_RESULT, {
    workspaceRoot: "/repo",
    modelId: "openrouter/openai/gpt-4o-mini",
    agentNote: "Handover <ready>"
  });

  assert.match(html, /<!doctype html>/i);
  assert.match(html, /The Night Shift Gazette/);
  assert.match(html, /@media print/);
  assert.match(html, /@page \{ size: A4 portrait/);
  assert.match(html, /window\.print\(\)/);
  assert.match(html, /https:\/\/sonarcloud\.io\/project\/overview\?id=titodoni_rondamalam/);
  assert.match(html, /Simplify regex &lt;backtracking&gt;/);
  assert.match(html, /Handover &lt;ready&gt;/);
  assert.match(html, /OMEGA MEMORY SKIP/);
  assert.match(html, /class="clip-add"/);
  assert.equal(escapeHtml(`<&>"'`), "&lt;&amp;&gt;&quot;&#39;");
  assert.equal(formatFailingConditions([]), null);

  const quietHtml = buildMorningNewspaperHtml({ issues: [], fixed: [], rejected: [], humanAttention: [] });
  assert.match(quietHtml, /Quiet Watch on the Main Branch/);
});

test("buildWebhookDigest and deliverWebhookDigest handle delivery and network errors", async () => {
  const digest = buildWebhookDigest(SAMPLE_RESULT, { modelId: "scripted" });
  assert.match(digest.text, /KEPT ISS-1/);
  assert.match(digest.text, /REVERTED ISS-2/);
  assert.equal(digest.summary.fixed, 1);
  assert.equal(digest.summary.memorySkipped, 1);

  const skipped = await deliverWebhookDigest("", digest);
  assert.equal(skipped.attempted, false);

  const ok = await deliverWebhookDigest("https://hooks.example/night", digest, {
    fetchImpl: async () => ({ ok: true, status: 204 })
  });
  assert.equal(ok.attempted, true);
  assert.equal(ok.delivered, true);
  assert.equal(ok.status, 204);

  const err = await deliverWebhookDigest("https://hooks.example/night", digest, {
    fetchImpl: async () => {
      throw new Error("connection refused");
    }
  });
  assert.equal(err.attempted, true);
  assert.equal(err.delivered, false);
  assert.match(err.error, /connection refused/);
});

test("buildUnifiedDiffSnippet and buildSoakSummaryMarkdown summarize changes and shifts", () => {
  assert.equal(buildUnifiedDiffSnippet({ beforeText: "same\n", afterText: "same\n", filePath: "a.js" }), null);
  const diff = buildUnifiedDiffSnippet({
    beforeText: "line1\nconst unused = 1;\nline3\n",
    afterText: "line1\nline3\n",
    filePath: "samples/sample-target.js"
  });
  assert.match(diff, /-const unused = 1;/);

  const soakMd = buildSoakSummaryMarkdown({
    startedAt: "2026-12-21T00:00:00.000Z",
    finishedAt: "2026-12-21T06:00:00.000Z",
    durationMs: 21_600_000,
    shifts: 2,
    succeeded: 2,
    failed: 0,
    entries: [
      {
        shift: 1,
        runId: "night-001",
        status: "succeeded",
        startedAt: "2026-12-21T00:00:00.000Z",
        finishedAt: "2026-12-21T00:04:00.000Z",
        fixed: 3,
        rejected: 1,
        memorySkipped: 0,
        humanAttention: 1
      },
      {
        shift: 2,
        runId: "night-002",
        status: "succeeded",
        startedAt: "2026-12-21T00:10:00.000Z",
        finishedAt: "2026-12-21T00:10:05.000Z",
        fixed: 0,
        rejected: 0,
        memorySkipped: 1,
        humanAttention: 1
      }
    ]
  });
  assert.match(soakMd, /6\.00h \(target 6\.0h\)/);
  assert.match(soakMd, /3 fixed, 1 rejected & reverted, 1 skipped via Omega memory/);
});
