import { tool } from "@future-agi/omega-sdk";
import { runFixLoop } from "./fixer.js";
import { atomicWriteJson, readJsonFile } from "./logging.js";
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
  logEvent,
  triageOptions = {},
  fixOptions = {}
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
    description: "Recall shared audit notes, such as the Triage agent's ranked issue list, from Omega memory.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        tags: { type: "array", items: { type: "string" } }
      },
      required: ["query"],
      additionalProperties: false
    },
    execute: async ({ query, tags }) => ({ notes: await memory.recall(query, tags ?? []) })
  });

  const runFixer = tool({
    name: "run_fixer",
    description:
      "For each safe ranked issue, snapshot the workspace, run Tirion headlessly, run local checks and the quality gate, keep only passing changes, revert failures, and return the outcomes for the morning report.",
    inputSchema: EMPTY_OBJECT_SCHEMA,
    execute: async () => {
      const triage = readJsonFile(paths.triageFile);
      if (!triage) {
        throw new Error("Triage result not found; run the Triage agent before the Fixer agent.");
      }
      const result = await runFixLoop({
        config,
        workspaceRoot,
        runId,
        triage,
        logEvent,
        ...fixOptions
      });
      atomicWriteJson(paths.fixResultsFile, result);
      return result;
    }
  });

  return { triageSonarIssues, recallAuditNotes, runFixer };
}
