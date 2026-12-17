import { join } from "node:path";
import { FileMemoryStore } from "@future-agi/omega-memory";
import { WORKSPACE_ID } from "./config.js";
import { nowIso } from "./logging.js";

const TRIAGE_TAG = "triage";
const REPORT_TAG = "report";

export function createAuditMemory(stateDir) {
  const store = new FileMemoryStore(join(stateDir, "memory.json"));

  async function putRecord({ runId, kind, content, tag, metadata }) {
    return store.put({
      scope: "workspace",
      workspaceId: WORKSPACE_ID,
      kind,
      content,
      tags: [WORKSPACE_ID, tag],
      importance: 0.8,
      metadata: { runId, recordedAt: nowIso(), ...metadata }
    });
  }

  return {
    saveTriage({ runId, triage }) {
      return putRecord({
        runId,
        kind: "episodic",
        content: `Triage for ${runId}:\n${JSON.stringify(triage, null, 2)}`,
        tag: TRIAGE_TAG,
        metadata: {
          role: "triage",
          mode: triage.mode ?? null,
          source: triage.source ?? null,
          projectKey: triage.projectKey ?? null
        }
      });
    },
    saveReport({ runId, report }) {
      return putRecord({
        runId,
        kind: "episodic",
        content: `Morning SonarQube fix report for ${runId}:\n${report}`,
        tag: REPORT_TAG,
        metadata: { role: "fixer" }
      });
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
