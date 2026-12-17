import { liveOrScripted, toolOutputs } from "@future-agi/omega-core/testing";
import { agent } from "@future-agi/omega-sdk";
import { buildMorningReport } from "./fixer.js";

export const TRIAGE_INSTRUCTIONS =
  "You are the Triage agent for a nightly SonarQube issue-fixing shift. Call triage_sonar_issues to fetch open SonarQube issues (or the bundled sample list when no token is configured), rank them by severity, and classify safe issues versus issues needing human attention. End with TRIAGE_READY.";

export const FIXER_INSTRUCTIONS =
  "You are the Fixer agent for a nightly SonarQube issue-fixing shift. Call recall_audit_notes with tags [\"triage\"] to load the Triage agent's saved result, then call run_fixer to hand each safe issue to Tirion, check local checks and the SonarQube quality gate, keep only passing changes, and revert failures. Return the complete Markdown morning report.";

const SCRIPTED_MODEL_ID = "scripted-nightly-sonar-fixer";
const DEFAULT_MAX_CALLS = 12;

function partToText(part) {
  if (typeof part === "string") {
    return part;
  }
  return typeof part?.text === "string" ? part.text : "";
}

function contentToText(content) {
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content.map(partToText).join("");
  }
  return "";
}

function lastUserText(request) {
  const userMessages = request.messages.filter((message) => message.role === "user");
  return contentToText(userMessages.at(-1)?.content);
}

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

function extractInputField(text, label) {
  const match = new RegExp(`^${label}:\\s*(.+)$`, "m").exec(text);
  return match?.[1]?.trim() ?? "unknown";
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
          arguments: { query: "triage ranked sonarqube issues", tags: ["triage"] }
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

  const userText = lastUserText(request);
  const runId = extractInputField(userText, "Run id");
  const workspaceRoot = extractInputField(userText, "Workspace root");
  const result = asObject(fixed);
  return {
    content: buildMorningReport(result, {
      runId: result.runId ?? runId,
      workspaceRoot
    })
  };
}

const ROLE_TURNS = {
  triage: triageTurn,
  fixer: fixerTurn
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
    name: "SonarQube issue fixer agent",
    instructions: FIXER_INSTRUCTIONS,
    model: model.id,
    tools: [tools.recallAuditNotes, tools.runFixer]
  });

  return { triage, fixer };
}
