import { join } from "node:path";
import { FileMemoryStore } from "@future-agi/omega-memory";
import { WORKSPACE_ID } from "./config.js";
import { nowIso } from "./logging.js";

const TRIAGE_TAG = "triage";
const OUTCOME_TAG = "issue-outcome";
const REPORT_TAG = "report";

function issueTag(issueKey) {
  return `issue:${String(issueKey ?? "unknown")}`;
}

export function createAuditMemory(stateDir) {
  const store = new FileMemoryStore(join(stateDir, "memory.json"));

  async function putRecord({ runId, kind, content, tags, metadata }) {
    return store.put({
      scope: "workspace",
      workspaceId: WORKSPACE_ID,
      kind,
      content,
      tags: [WORKSPACE_ID, ...tags],
      importance: 0.8,
      metadata: { runId, recordedAt: nowIso(), ...metadata }
    });
  }

  async function listWorkspaceRecords() {
    const records = await store.list("workspace", { workspaceId: WORKSPACE_ID });
    return [...records].sort((left, right) =>
      String(right.metadata?.recordedAt ?? right.createdAt ?? "").localeCompare(
        String(left.metadata?.recordedAt ?? left.createdAt ?? "")
      )
    );
  }

  return {
    saveTriage({ runId, triage }) {
      return putRecord({
        runId,
        kind: "episodic",
        content: `Triage for ${runId}:\n${JSON.stringify(triage, null, 2)}`,
        tags: [TRIAGE_TAG],
        metadata: {
          role: "triage",
          mode: triage.mode ?? null,
          source: triage.source ?? null,
          projectKey: triage.projectKey ?? null,
          triage
        }
      });
    },

    async loadTriage(runId) {
      const records = await listWorkspaceRecords();
      const match = records.find(
        (record) => record.tags?.includes(TRIAGE_TAG) && record.metadata?.runId === runId
      );
      if (!match) {
        return null;
      }
      if (match.metadata?.triage && typeof match.metadata.triage === "object") {
        return match.metadata.triage;
      }
      const prefix = `Triage for ${runId}:\n`;
      const raw = String(match.content ?? "");
      const jsonText = raw.startsWith(prefix) ? raw.slice(prefix.length) : raw;
      try {
        return JSON.parse(jsonText);
      } catch {
        return null;
      }
    },

    saveIssueOutcome({ runId, issue, status, fileSha256, reason = null, gateStatus = null }) {
      const issueKey = String(issue?.key ?? "unknown");
      return putRecord({
        runId,
        kind: "episodic",
        content: `Issue ${issueKey} (${issue?.rule ?? "unknown"}) in ${runId}: ${status}${
          reason ? ` — ${reason}` : ""
        }`,
        tags: [OUTCOME_TAG, issueTag(issueKey)],
        metadata: {
          role: "fixer",
          issueKey,
          rule: issue?.rule ?? null,
          file: issue?.file ?? null,
          status,
          fileSha256: fileSha256 ?? null,
          reason,
          gateStatus
        }
      });
    },

    async findPriorCompletion({ issueKey, excludeRunId }) {
      if (!issueKey) {
        return null;
      }
      const tag = issueTag(issueKey);
      const records = await listWorkspaceRecords();
      for (const record of records) {
        if (!record.tags?.includes(OUTCOME_TAG) || !record.tags?.includes(tag)) {
          continue;
        }
        const meta = record.metadata ?? {};
        if (excludeRunId && meta.runId === excludeRunId) {
          continue;
        }
        if (meta.status !== "fixed") {
          return null;
        }
        return {
          runId: meta.runId ?? "prior-run",
          recordedAt: meta.recordedAt ?? record.createdAt ?? null
        };
      }
      return null;
    },

    async findPriorRejection({ issueKey, fileSha256, excludeRunId }) {
      if (!issueKey || !fileSha256) {
        return null;
      }
      const tag = issueTag(issueKey);
      const records = await listWorkspaceRecords();
      for (const record of records) {
        if (!record.tags?.includes(OUTCOME_TAG) || !record.tags?.includes(tag)) {
          continue;
        }
        const meta = record.metadata ?? {};
        if (excludeRunId && meta.runId === excludeRunId) {
          continue;
        }
        if (meta.fileSha256 !== fileSha256) {
          continue;
        }
        if (meta.status === "fixed") {
          return null;
        }
        if (meta.status === "rejected") {
          return {
            runId: meta.runId ?? "prior-run",
            reason: meta.reason ?? "Previously rejected on identical file contents.",
            fileSha256,
            recordedAt: meta.recordedAt ?? record.createdAt ?? null
          };
        }
      }
      return null;
    },

    saveReport({ runId, report, summary = {} }) {
      return putRecord({
        runId,
        kind: "episodic",
        content: `Morning SonarQube fix report for ${runId}:\n${report}`,
        tags: [REPORT_TAG],
        metadata: { role: "reporter", ...summary }
      });
    },

    async recentReports(limit = 5) {
      const records = await listWorkspaceRecords();
      return records
        .filter((record) => record.tags?.includes(REPORT_TAG))
        .slice(0, limit)
        .map((record) => ({
          id: record.id,
          runId: record.metadata?.runId ?? null,
          recordedAt: record.metadata?.recordedAt ?? record.createdAt ?? null,
          fixed: record.metadata?.fixed ?? null,
          rejected: record.metadata?.rejected ?? null,
          memorySkipped: record.metadata?.memorySkipped ?? null
        }));
    },

    async recall(query, tags = []) {
      const results = await store.search({
        text: query,
        scopes: ["workspace"],
        workspaceId: WORKSPACE_ID,
        ...(tags.length > 0 ? { tags } : {}),
        limit: 5
      });
      return results.map((result) => ({
        id: result.record.id,
        content: result.record.content,
        tags: result.record.tags,
        createdAt: result.record.createdAt
      }));
    }
  };
}
