import { liveOrScripted, toolOutputs } from "@future-agi/omega-core/testing";
import { agent } from "@future-agi/omega-sdk";
import { buildMorningReport } from "./report.js";

export const TRIAGE_INSTRUCTIONS =
  "You are the Triage agent for a nightly SonarQube issue-fixing shift. Call triage_sonar_issues once to fetch open SonarQube issues (or the bundled sample list when no token is configured), rank them by severity, and classify safe issues versus issues needing human attention. Return a concise triage summary ending with TRIAGE_READY.";

export const FIXER_INSTRUCTIONS =
  "You are the Fixer agent for a nightly SonarQube issue-fixing shift. First call recall_audit_notes with query \"triage ranked sonarqube issues\" and tags [\"triage\", \"issue-outcome\"] to inspect shared Omega memory, then call run_fixer once to hand safe issues to Tirion, enforce local checks and the SonarQube quality gate, keep only passing fixes, and revert failures. Return a concise fix summary ending with FIXER_READY.";

export const REPORTER_INSTRUCTIONS =
  "You are the Morning Handover Reporter agent for a nightly SonarQube issue-fixing shift. First call recall_audit_notes with query \"recent morning shift outcomes\" and tags [\"report\", \"issue-outcome\"], then call render_morning_handover once to publish the Markdown report, HTML morning dashboard, and webhook digest. Return the complete Markdown morning report from render_morning_handover.";

const SCRIPTED_MODEL_ID = "scripted-nightly-sonar-fixer";
const DEFAULT_MAX_CALLS = 18;

function toolOutputByName(request, name) {
  return toolOutputs(request)
    .filter((entry) => entry.name === name)
    .at(-1)?.output;
}

function asObject(value) {
  if (value && typeof value === "object") {
    return value;
  }
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

function triageTurn(request) {
  const triage = toolOutputByName(request, "triage_sonar_issues");
  if (triage === undefined) {
    return {
      content: "",
      toolCalls: [{ id: "triage-fetch-1", name: "triage_sonar_issues", arguments: {} }]
    };
  }

  const result = asObject(triage);
  const issues = Array.isArray(result.issues) ? result.issues : [];
  const safe = Array.isArray(result.safeIssues) ? result.safeIssues : issues.filter((issue) => issue.safe);
  const humanAttention = Array.isArray(result.humanAttention) ? result.humanAttention : [];
  const lines = [
    "TRIAGE_READY",
    `Mode: ${result.mode ?? "unknown"}`,
    `Source: ${result.source ?? "unknown"}`,
    `Project: ${result.projectKey ?? "unknown"}`,
    `Ranked issues: ${issues.length}`,
    `Safe to attempt: ${safe.length}`,
    `Needs human attention: ${humanAttention.length}`
  ];
  if (result.error) {
    lines.push(`Triage error: ${result.error}`);
  }
  if (result.notice) {
    lines.push(`Notice: ${result.notice}`);
  }
  return { content: lines.join("\n") };
}

function fixerTurn(request) {
  const recalled = toolOutputByName(request, "recall_audit_notes");
  if (recalled === undefined) {
    return {
      content: "",
      toolCalls: [
        {
          id: "fixer-recall-1",
          name: "recall_audit_notes",
          arguments: { query: "triage ranked sonarqube issues", tags: ["triage", "issue-outcome"] }
        }
      ]
    };
  }

  const fixed = toolOutputByName(request, "run_fixer");
  if (fixed === undefined) {
    return {
      content: "",
      toolCalls: [{ id: "fixer-run-1", name: "run_fixer", arguments: {} }]
    };
  }

  const result = asObject(fixed);
  const fixedCount = Array.isArray(result.fixed) ? result.fixed.length : 0;
  const rejectedCount = Array.isArray(result.rejected) ? result.rejected.length : 0;
  const skippedCount = Array.isArray(result.memorySkipped) ? result.memorySkipped.length : 0;
  const humanCount = Array.isArray(result.humanAttention) ? result.humanAttention.length : 0;
  return {
    content: [
      "FIXER_READY",
      `Fixed: ${fixedCount}`,
      `Rejected: ${rejectedCount}`,
      `Skipped via memory: ${skippedCount}`,
      `Needs human attention: ${humanCount}`
    ].join("\n")
  };
}

function reporterTurn(request) {
  const recalled = toolOutputByName(request, "recall_audit_notes");
  if (recalled === undefined) {
    return {
      content: "",
      toolCalls: [
        {
          id: "reporter-recall-1",
          name: "recall_audit_notes",
          arguments: { query: "recent morning shift outcomes", tags: ["report", "issue-outcome"] }
        }
      ]
    };
  }

  const handover = toolOutputByName(request, "render_morning_handover");
  if (handover === undefined) {
    return {
      content: "",
      toolCalls: [{ id: "reporter-render-1", name: "render_morning_handover", arguments: {} }]
    };
  }

  const parsed = asObject(handover);
  if (typeof parsed.report === "string" && parsed.report.trim()) {
    return { content: parsed.report };
  }
  return { content: buildMorningReport(parsed) };
}

const ROLE_TURNS = {
  triage: triageTurn,
  fixer: fixerTurn,
  reporter: reporterTurn
};

function scriptedTurn(request) {
  const turn = ROLE_TURNS[request.agent?.id];
  if (!turn) {
    throw new Error(`No scripted turn for agent ${request.agent?.id ?? "unknown"}`);
  }
  return turn(request);
}

export function createAuditModel({ env = process.env, maxCalls = DEFAULT_MAX_CALLS } = {}) {
  return liveOrScripted({
    env,
    maxCalls,
    scripted: {
      id: SCRIPTED_MODEL_ID,
      turns: Array.from({ length: maxCalls }, () => scriptedTurn)
    }
  });
}

export function createAgents(model, tools) {
  const triage = agent({
    id: "triage",
    name: "SonarQube issue triage agent",
    instructions: TRIAGE_INSTRUCTIONS,
    model: model.id,
    tools: [tools.triageSonarIssues]
  });

  const fixer = agent({
    id: "fixer",
    name: "Tirion fix and gate verification agent",
    instructions: FIXER_INSTRUCTIONS,
    model: model.id,
    tools: [tools.recallAuditNotes, tools.runFixer]
  });

  const reporter = agent({
    id: "reporter",
    name: "Morning handover and dashboard agent",
    instructions: REPORTER_INSTRUCTIONS,
    model: model.id,
    tools: [tools.recallAuditNotes, tools.renderMorningHandover]
  });

  return { triage, fixer, reporter };
}
