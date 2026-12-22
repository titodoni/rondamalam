import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  AgentWorkflowRunner,
  agentStep,
  defineWorkflow,
  inputStep,
  outputStep
} from "@future-agi/omega-core";
import { createOmega } from "@future-agi/omega-sdk";
import { createAgents, createAuditModel } from "./agents.js";
import { resolveConfig, WORKSPACE_ID } from "./config.js";
import { appendJsonLine, atomicWriteJson, atomicWriteText, ensureDir, nowIso, readJsonFile } from "./logging.js";
import { createAuditMemory } from "./memory.js";
import { buildMorningNewspaperHtml, buildMorningReport, buildWebhookDigest } from "./report.js";
import { createAuditTools } from "./tools.js";

const RUN_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MAX_LOG_OUTPUT = 4000;
const STATUS_RUNNING = "running";
const STATUS_SUCCEEDED = "succeeded";
const STATUS_FAILED = "failed";

export function assertValidRunId(runId) {
  if (typeof runId !== "string" || !RUN_ID_PATTERN.test(runId) || runId.includes("..")) {
    throw new Error(`Invalid run id: ${String(runId)}`);
  }
  return runId;
}

export function createRunId(date = new Date()) {
  const stamp = date.toISOString().replaceAll(/[-:.]/g, "");
  return `run-${stamp}-${randomUUID().slice(0, 8)}`;
}

export function auditPaths(config, runId) {
  assertValidRunId(runId);
  const runDir = join(config.runsDir, runId);
  return {
    runDir,
    eventsFile: join(runDir, "events.jsonl"),
    checkpointsLog: join(runDir, "checkpoints.jsonl"),
    reportFile: join(runDir, "morning-report.md"),
    newspaperFile: join(runDir, "newspaper.html"),
    digestFile: join(runDir, "digest.json"),
    triageFile: join(runDir, "triage.json"),
    fixResultsFile: join(runDir, "fix-results.json"),
    checkpointFile: join(config.stateDir, "checkpoints", `${runId}.json`),
    stateFile: join(config.stateDir, "runs", `${runId}.json`)
  };
}

function partToText(part) {
  if (typeof part === "string") {
    return part;
  }
  return typeof part?.text === "string" ? part.text : "";
}

export function extractText(value) {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(partToText).join("");
  }
  if (value && typeof value === "object") {
    if (typeof value.content === "string") {
      return value.content;
    }
    if (value.content !== undefined) {
      return extractText(value.content);
    }
    return JSON.stringify(value);
  }
  return value === undefined || value === null ? "" : String(value);
}

function summarizeOutput(output) {
  const text = extractText(output);
  return text.length > MAX_LOG_OUTPUT ? `${text.slice(0, MAX_LOG_OUTPUT)}…` : text;
}

function summarizeStep(step) {
  if (!step) {
    return undefined;
  }
  return {
    nodeId: step.nodeId,
    kind: step.kind,
    status: step.status,
    superstep: step.superstep,
    ...(step.attempts !== undefined ? { attempts: step.attempts } : {}),
    ...(step.error ? { error: step.error } : {}),
    ...(step.output !== undefined ? { output: summarizeOutput(step.output) } : {})
  };
}

function summarizeCheckpoint(checkpoint) {
  return {
    phase: checkpoint.phase,
    superstep: checkpoint.superstep,
    completedNodeIds: checkpoint.completedNodeIds,
    nextNodeIds: checkpoint.nextNodeIds
  };
}

export function createAuditWorkflow(model, tools) {
  const agents = createAgents(model, tools);
  const workflow = defineWorkflow({
    id: "nightly-sonarqube-fix",
    name: "Nightly SonarQube triage, Tirion fix, and morning handover shift",
    description:
      "Triage agent fetches and ranks open SonarQube issues; Fixer agent hands safe issues to Tirion with cross-shift memory and quality-gate rollback; Reporter agent publishes the Markdown report, HTML dashboard, and webhook digest.",
    steps: [
      inputStep("input"),
      agentStep("triage", agents.triage, {
        input:
          "Run the nightly SonarQube issue triage.\nWorkspace root: {{input.workspaceRoot}}\nRun id: {{input.runId}}\nCall triage_sonar_issues, then return a concise triage summary ending with TRIAGE_READY."
      }),
      agentStep("fixer", agents.fixer, {
        input:
          "Workspace root: {{input.workspaceRoot}}\nRun id: {{input.runId}}\nTriage summary:\n{{nodes.triage.content}}\nCall recall_audit_notes with tags [\"triage\", \"issue-outcome\"], then call run_fixer, then return a concise fix summary ending with FIXER_READY."
      }),
      agentStep("reporter", agents.reporter, {
        input:
          "Workspace root: {{input.workspaceRoot}}\nRun id: {{input.runId}}\nFixer summary:\n{{nodes.fixer.content}}\nCall recall_audit_notes with tags [\"report\", \"issue-outcome\"], then call render_morning_handover, then return the complete Markdown morning report."
      }),
      outputStep("final", { inputFrom: "nodes.reporter.content" })
    ]
  }).workflow;

  return { workflow, agents: [agents.triage, agents.fixer, agents.reporter] };
}

function buildEventRecord(event) {
  const record = { kind: event.kind, workflowRunId: event.workflowRunId, traceId: event.traceId };
  for (const field of ["superstep", "nodeId", "nodeKind", "attempt", "error"]) {
    if (event[field] !== undefined) {
      record[field] = event[field];
    }
  }
  if (event.step !== undefined) {
    record.step = summarizeStep(event.step);
  }
  if (event.checkpoint !== undefined) {
    record.checkpoint = summarizeCheckpoint(event.checkpoint);
  }
  if (event.kind === "workflow.finished") {
    record.output = summarizeOutput(event.output);
  }
  return record;
}

function resolveFinalHandover({ output, paths, runId, workspaceRoot, modelId }) {
  const rawOutput = extractText(output).trim();
  const fixResults = readJsonFile(paths.fixResultsFile);
  if (fixResults) {
    const isFullReport = rawOutput.includes("# Morning SonarQube Fix Report");
    const meta = {
      runId,
      workspaceRoot,
      modelId,
      agentNote: isFullReport ? "" : rawOutput
    };
    const report = isFullReport ? rawOutput : buildMorningReport(fixResults, meta);
    const newspaper =
      existsSync(paths.newspaperFile) && isFullReport
        ? readFileSync(paths.newspaperFile, "utf8")
        : buildMorningNewspaperHtml(fixResults, meta);
    const digest = readJsonFile(paths.digestFile) ?? buildWebhookDigest(fixResults, meta);
    return { report, newspaper, digest, fixResults };
  }
  if (!rawOutput) {
    return null;
  }
  return { report: rawOutput, newspaper: null, digest: null, fixResults: null };
}

function createAuditSession({ config, runId, workspaceRoot, modelId, memory, paths, extraOnEvent }) {
  let finalized = false;

  function logRecord(record, { notify = true } = {}) {
    const stamped = { timestamp: nowIso(), runId, ...record };
    appendJsonLine(paths.eventsFile, stamped);
    if (notify && extraOnEvent) {
      extraOnEvent(stamped);
    }
  }

  function updateState(patch) {
    const current = readJsonFile(paths.stateFile) ?? { runId, startedAt: nowIso() };
    atomicWriteJson(paths.stateFile, { ...current, ...patch, updatedAt: nowIso() });
  }

  async function finalizeReport(output) {
    if (finalized) {
      return;
    }
    const resolved = resolveFinalHandover({ output, paths, runId, workspaceRoot, modelId });
    if (!resolved) {
      return;
    }
    const reportText = resolved.report.endsWith("\n") ? resolved.report : `${resolved.report}\n`;
    const latestReportPath = join(config.runsDir, "latest-report.md");
    atomicWriteText(paths.reportFile, reportText);
    atomicWriteText(latestReportPath, reportText);

    if (resolved.newspaper) {
      atomicWriteText(paths.newspaperFile, resolved.newspaper);
      atomicWriteText(join(config.runsDir, "latest-newspaper.html"), resolved.newspaper);
    }
    if (resolved.digest) {
      atomicWriteJson(paths.digestFile, resolved.digest);
      atomicWriteJson(join(config.runsDir, "latest-digest.json"), resolved.digest);
    }

    logRecord({
      kind: "report.written",
      reportPath: paths.reportFile,
      latestReportPath,
      newspaperPath: existsSync(paths.newspaperFile) ? paths.newspaperFile : null,
      digestPath: existsSync(paths.digestFile) ? paths.digestFile : null
    });
    const existing = readJsonFile(paths.stateFile) ?? {};
    if (existing.status !== STATUS_SUCCEEDED) {
      const counts = {
        fixed: resolved.fixResults?.fixed?.length ?? 0,
        rejected: resolved.fixResults?.rejected?.length ?? 0,
        memorySkipped: resolved.fixResults?.memorySkipped?.length ?? 0,
        humanAttention: resolved.fixResults?.humanAttention?.length ?? 0
      };
      updateState({
        status: STATUS_SUCCEEDED,
        finishedAt: nowIso(),
        reportPath: paths.reportFile,
        newspaperPath: existsSync(paths.newspaperFile) ? paths.newspaperFile : null,
        counts
      });
      await memory.saveReport({ runId, report: reportText, summary: counts });
    }
    finalized = true;
  }

  function handleCheckpoint(event) {
    if (event.kind !== "workflow.checkpointed" || !event.checkpoint) {
      return;
    }
    atomicWriteJson(paths.checkpointFile, {
      runId,
      workflowRunId: event.workflowRunId,
      savedAt: nowIso(),
      checkpoint: event.checkpoint
    });
    appendJsonLine(paths.checkpointsLog, {
      timestamp: nowIso(),
      phase: event.checkpoint.phase,
      superstep: event.checkpoint.superstep,
      completedNodeIds: event.checkpoint.completedNodeIds,
      nextNodeIds: event.checkpoint.nextNodeIds
    });
    updateState({ status: STATUS_RUNNING, lastCheckpoint: summarizeCheckpoint(event.checkpoint) });
  }

  async function onEvent(event) {
    logRecord(buildEventRecord(event), { notify: false });
    handleCheckpoint(event);
    if (event.kind === "workflow.finished") {
      await finalizeReport(event.output);
    }
    if (event.kind === "workflow.failed") {
      updateState({ status: STATUS_FAILED, error: event.error ?? "workflow failed" });
    }
    if (extraOnEvent) {
      await extraOnEvent(event);
    }
  }

  return { onEvent, finalizeReport, updateState, logEvent: logRecord };
}

function prepareAudit({
  config,
  runId,
  workspaceRoot,
  model,
  memory,
  paths,
  extraOnEvent,
  triageOptions,
  fixOptions,
  webhookOptions
}) {
  const resolvedModel = model ?? createAuditModel({ env: config.modelEnv });
  const session = createAuditSession({
    config,
    runId,
    workspaceRoot,
    modelId: resolvedModel.id,
    memory,
    paths,
    extraOnEvent
  });
  const tools = createAuditTools({
    workspaceRoot,
    memory,
    config,
    runId,
    paths,
    modelId: resolvedModel.id,
    logEvent: session.logEvent,
    triageOptions,
    fixOptions,
    webhookOptions
  });
  const { workflow, agents } = createAuditWorkflow(resolvedModel, tools);
  const app = createOmega({ providers: [resolvedModel], agents });
  const runner = new AgentWorkflowRunner({
    runtime: app.runtime,
    agents: agents.map((entry) => entry.spec),
    onEvent: session.onEvent
  });
  return { model: resolvedModel, workflow, agents, session, runner };
}

async function finishAudit({ run, runId, paths, session }) {
  if (run.status === STATUS_SUCCEEDED) {
    await session.finalizeReport(run.output);
    const fixResults = readJsonFile(paths.fixResultsFile);
    const counts = {
      fixed: fixResults?.fixed?.length ?? 0,
      rejected: fixResults?.rejected?.length ?? 0,
      memorySkipped: fixResults?.memorySkipped?.length ?? 0,
      humanAttention: fixResults?.humanAttention?.length ?? 0
    };
    const newspaperPath = existsSync(paths.newspaperFile) ? paths.newspaperFile : null;
    session.updateState({
      status: STATUS_SUCCEEDED,
      finishedAt: nowIso(),
      reportPath: paths.reportFile,
      newspaperPath,
      counts
    });
    return {
      runId,
      status: STATUS_SUCCEEDED,
      output: run.output,
      reportPath: paths.reportFile,
      newspaperPath,
      digestPath: existsSync(paths.digestFile) ? paths.digestFile : null,
      eventsFile: paths.eventsFile,
      ...counts,
      run
    };
  }

  const outputError =
    run.output && typeof run.output === "object" && typeof run.output.error === "string" ? run.output.error : undefined;
  const error = outputError ?? `Workflow ended with status ${run.status}`;
  session.updateState({ status: STATUS_FAILED, error, finishedAt: nowIso() });
  return {
    runId,
    status: run.status,
    output: run.output,
    error,
    reportPath: null,
    newspaperPath: null,
    eventsFile: paths.eventsFile,
    run
  };
}

export async function runAudit(options = {}) {
  const config = options.config ?? resolveConfig();
  const workspaceRoot = resolve(options.workspaceRoot ?? config.workspaceRoot);
  if (!existsSync(workspaceRoot)) {
    throw new Error(`Workspace root does not exist: ${workspaceRoot}`);
  }
  const runId = assertValidRunId(options.runId ?? createRunId());
  const paths = auditPaths(config, runId);
  ensureDir(paths.runDir);
  ensureDir(join(config.stateDir, "checkpoints"));
  ensureDir(join(config.stateDir, "runs"));

  const existingState = readJsonFile(paths.stateFile);
  if (existingState?.status === STATUS_SUCCEEDED) {
    throw new Error(`Run ${runId} already succeeded; use resume or a new run id`);
  }

  const memory = createAuditMemory(config.stateDir);
  const workflowInput = options.input ?? { workspaceRoot, runId, requestedAt: nowIso() };
  const prepared = prepareAudit({
    config,
    runId,
    workspaceRoot,
    model: options.model,
    memory,
    paths,
    extraOnEvent: options.onEvent,
    triageOptions: options.triageOptions,
    fixOptions: options.fixOptions,
    webhookOptions: options.webhookOptions
  });

  atomicWriteJson(paths.stateFile, {
    runId,
    status: STATUS_RUNNING,
    workspaceRoot,
    modelId: prepared.model.id,
    savedConfig: {
      sonarProjectKey: config.sonarProjectKey,
      sonarOrganization: config.sonarOrganization,
      localCheckCommand: config.localCheckCommand,
      maxIssuesPerShift: config.maxIssuesPerShift,
      backlogFile: config.backlogFile ?? null
    },
    input: workflowInput,
    startedAt: nowIso(),
    updatedAt: nowIso()
  });
  prepared.session.logEvent({ kind: "workflow.model.selected", modelId: prepared.model.id });

  const run = await prepared.runner.run(prepared.workflow, {
    input: workflowInput,
    workspaceId: WORKSPACE_ID,
    metadata: { runId }
  });
  return finishAudit({ run, runId, paths, session: prepared.session });
}

export async function resumeAudit(options = {}) {
  const config = options.config ?? resolveConfig();
  const runId = assertValidRunId(options.runId ?? findLatestRunId(config));
  const paths = auditPaths(config, runId);
  const saved = readJsonFile(paths.checkpointFile);
  if (!saved?.checkpoint) {
    throw new Error(`No saved checkpoint found for run ${runId}`);
  }

  const state = readJsonFile(paths.stateFile) ?? {};
  const mergedConfig = state.savedConfig ? { ...config, ...state.savedConfig } : config;
  const checkpointInput = saved.checkpoint.state?.input;
  const workspaceRoot = resolve(
    options.workspaceRoot ?? state.workspaceRoot ?? checkpointInput?.workspaceRoot ?? mergedConfig.workspaceRoot
  );
  const baseInput = state.input ?? checkpointInput ?? { requestedAt: nowIso() };
  const workflowInput = { ...baseInput, workspaceRoot, runId };
  const memory = createAuditMemory(mergedConfig.stateDir);
  const prepared = prepareAudit({
    config: mergedConfig,
    runId,
    workspaceRoot,
    model: options.model,
    memory,
    paths,
    extraOnEvent: options.onEvent,
    triageOptions: options.triageOptions,
    fixOptions: options.fixOptions,
    webhookOptions: options.webhookOptions
  });
  prepared.session.logEvent({ kind: "workflow.resumed", modelId: prepared.model.id });
  const run = await prepared.runner.resume(
    prepared.workflow,
    { input: workflowInput, workspaceId: WORKSPACE_ID, metadata: { runId } },
    { checkpoint: saved.checkpoint }
  );
  return finishAudit({ run, runId, paths, session: prepared.session });
}

export function findLatestRunId(config) {
  const stateRunsDir = join(config.stateDir, "runs");
  if (!existsSync(stateRunsDir)) {
    throw new Error("No saved runs found");
  }
  const files = readdirSync(stateRunsDir).filter((name) => name.endsWith(".json"));
  let latest;
  for (const file of files) {
    const state = readJsonFile(join(stateRunsDir, file));
    if (!state?.runId) {
      continue;
    }
    const stateTime = String(state.updatedAt ?? state.startedAt ?? "");
    const latestTime = String(latest?.updatedAt ?? latest?.startedAt ?? "");
    if (!latest || stateTime > latestTime) {
      latest = state;
    }
  }
  if (!latest) {
    throw new Error("No saved runs found");
  }
  return latest.runId;
}

export async function runOrResumeAudit(options = {}) {
  const config = options.config ?? resolveConfig();
  const runId = assertValidRunId(options.runId ?? createRunId());
  const paths = auditPaths(config, runId);
  const state = readJsonFile(paths.stateFile);

  if (state?.status === STATUS_SUCCEEDED) {
    return {
      runId,
      status: STATUS_SUCCEEDED,
      alreadyCompleted: true,
      reportPath: paths.reportFile,
      newspaperPath: existsSync(paths.newspaperFile) ? paths.newspaperFile : null,
      eventsFile: paths.eventsFile
    };
  }

  if (state && readJsonFile(paths.checkpointFile)?.checkpoint) {
    return resumeAudit({ ...options, config, runId });
  }

  return runAudit({ ...options, config, runId });
}
