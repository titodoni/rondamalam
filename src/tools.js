import { join } from "node:path";
import { tool } from "@future-agi/omega-sdk";
import { runFixLoop } from "./fixer.js";
import { atomicWriteJson, atomicWriteText, readJsonFile, readJsonLines } from "./logging.js";
import {
  buildMorningNewspaperHtml,
  buildMorningReport,
  buildWebhookDigest,
  deliverWebhookDigest,
  generateTirionEditorial
} from "./report.js";
import { buildTriageResult } from "./sonar.js";

const EMPTY_OBJECT_SCHEMA = {
  type: "object",
  properties: {},
  additionalProperties: false
};

export function createAuditTools({
  workspaceRoot,
  memory,
  config,
  runId,
  paths,
  modelId = null,
  logEvent,
  triageOptions = {},
  fixOptions = {},
  webhookOptions = {}
}) {
  function record(event) {
    if (typeof logEvent === "function") {
      logEvent(event);
    }
  }

  const triageSonarIssues = tool({
    name: "triage_sonar_issues",
    description:
      "Fetch open SonarQube issues for this project (or the bundled sample list when no token is configured), rank them by severity, and classify each as safe or needing human attention.",
    inputSchema: EMPTY_OBJECT_SCHEMA,
    execute: async () => {
      const triage = await buildTriageResult(config, { workspaceRoot, ...triageOptions });

      if (triage.error) {
        record({ kind: "triage.error", mode: triage.mode, error: triage.error });
      } else {
        record({
          kind: "triage.fetched",
          mode: triage.mode,
          source: triage.source,
          projectKey: triage.projectKey,
          count: triage.issues.length,
          notice: triage.notice
        });
        for (const issue of triage.issues) {
          record({
            kind: "issue.fetched",
            issueKey: issue.key,
            severity: issue.severity,
            type: issue.type,
            rule: issue.rule,
            file: issue.file,
            line: issue.line ?? null
          });
          record({
            kind: "issue.ranked",
            issueKey: issue.key,
            rank: issue.rank,
            severity: issue.severity
          });
          record({
            kind: "issue.classified",
            issueKey: issue.key,
            safe: issue.safe,
            reason: issue.unsafeReason
          });
        }
      }

      atomicWriteJson(paths.triageFile, triage);
      await memory.saveTriage({ runId, triage });
      return triage;
    }
  });

  const recallAuditNotes = tool({
    name: "recall_audit_notes",
    description:
      "Recall shared audit notes, triage payloads, prior cross-shift issue outcomes, and recent shift reports from Omega memory.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        tags: { type: "array", items: { type: "string" } }
      },
      required: ["query"],
      additionalProperties: false
    },
    execute: async ({ query, tags }) => ({
      notes: await memory.recall(query, tags ?? []),
      recentShifts: await memory.recentReports(5)
    })
  });

  const runFixer = tool({
    name: "run_fixer",
    description:
      "Load the ranked triage payload from Omega memory, skip unchanged files previously rejected across shifts, snapshot the workspace, run Tirion headlessly, verify local checks and the SonarQube quality gate, keep only passing changes, revert failures, and save outcomes.",
    inputSchema: EMPTY_OBJECT_SCHEMA,
    execute: async () => {
      const fromMemory = await memory.loadTriage(runId);
      const triage = fromMemory ?? readJsonFile(paths.triageFile);
      if (!triage) {
        throw new Error("Triage result not found in Omega memory or disk; run the Triage agent before the Fixer agent.");
      }
      record({ kind: "triage.handoff.loaded", source: fromMemory ? "omega-memory" : "disk" });
      const result = await runFixLoop({
        config,
        workspaceRoot,
        runId,
        triage,
        memory,
        logEvent,
        ...fixOptions
      });
      atomicWriteJson(paths.fixResultsFile, result);
      return result;
    }
  });

  const renderMorningHandover = tool({
    name: "render_morning_handover",
    description:
      "Render and persist the Markdown morning report, printable broadsheet Morning Newspaper HTML edition, and Slack/Discord webhook digest from the Fixer agent's saved results.",
    inputSchema: {
      type: "object",
      properties: {
        note: { type: "string" }
      },
      additionalProperties: false
    },
    execute: async ({ note } = {}) => {
      const fixResults = readJsonFile(paths.fixResultsFile);
      if (!fixResults) {
        throw new Error("Fix results not found; run the Fixer agent before rendering the morning handover.");
      }
      const events = readJsonLines(paths.eventsFile);
      const resumes = events.filter((event) => event.kind === "workflow.resumed");
      const recoveries = events.filter((event) => event.kind === "issue.recovered");
      const recoverySummary =
        resumes.length > 0 || recoveries.length > 0
          ? {
              resumedCount: resumes.length,
              lastResumedAt: resumes.at(-1)?.timestamp ?? null,
              recoveredIssues: recoveries.map((event) => event.issueKey).filter(Boolean)
            }
          : null;

      let editorial = null;
      if (fixResults.mode === "live" && (fixResults.fixed?.length > 0 || fixResults.rejected?.length > 0)) {
        try {
          editorial = await generateTirionEditorial({
            result: fixResults,
            meta: { runId, workspaceRoot, modelId, recovery: recoverySummary },
            config,
            workspaceRoot
          });
          if (editorial) {
            record({ kind: "handover.editorial.generated", source: "tirion" });
          }
        } catch {
          editorial = null;
        }
      }

      const meta = { runId, workspaceRoot, modelId, agentNote: note ?? "", recovery: recoverySummary, editorial };
      const report = buildMorningReport(fixResults, meta);
      const newspaper = buildMorningNewspaperHtml(fixResults, meta);
      const digest = buildWebhookDigest(fixResults, meta);

      const reportText = report.endsWith("\n") ? report : `${report}\n`;
      atomicWriteText(paths.reportFile, reportText);
      atomicWriteText(join(config.runsDir, "latest-report.md"), reportText);
      atomicWriteText(paths.newspaperFile, newspaper);
      atomicWriteText(join(config.runsDir, "latest-newspaper.html"), newspaper);
      atomicWriteJson(paths.digestFile, digest);
      atomicWriteJson(join(config.runsDir, "latest-digest.json"), digest);

      const webhookResult = await deliverWebhookDigest(config.morningWebhookUrl, digest, webhookOptions);
      if (webhookResult.attempted) {
        record({
          kind: webhookResult.delivered ? "webhook.delivered" : "webhook.failed",
          status: webhookResult.status,
          error: webhookResult.error ?? null
        });
      }

      record({
        kind: "handover.rendered",
        reportPath: paths.reportFile,
        newspaperPath: paths.newspaperFile,
        digestPath: paths.digestFile,
        webhookDelivered: webhookResult.delivered
      });

      return {
        report,
        reportPath: paths.reportFile,
        newspaperPath: paths.newspaperFile,
        digestPath: paths.digestFile,
        summary: digest.summary
      };
    }
  });

  return { triageSonarIssues, recallAuditNotes, runFixer, renderMorningHandover };
}
