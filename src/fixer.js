import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runExecutable, runShellCommand } from "./command.js";
import { checkQualityGate } from "./gate.js";
import { atomicWriteJson, atomicWriteText, nowIso, readJsonFile } from "./logging.js";
import { buildMorningReport } from "./report.js";
import {
  buildUnifiedDiffSnippet,
  createSnapshot,
  hashFileIfExists,
  restoreSnapshot,
  safeIssueKey
} from "./snapshot.js";

export { buildMorningReport };

export function progressPath(config, runId) {
  return join(config.stateDir, "progress", `${runId}.json`);
}

export function loadProgress(config, runId) {
  const existing = readJsonFile(progressPath(config, runId));
  if (existing?.issues) {
    return existing;
  }
  return {
    runId,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    issues: {}
  };
}

export function saveProgress(config, runId, progress) {
  const record = { ...progress, runId, updatedAt: nowIso() };
  atomicWriteJson(progressPath(config, runId), record);
  return record;
}

const BUILD_TASK_TYPE = "BUILD_TASK";

function buildTaskPrompt(issue, config) {
  const lines = [
    "Build exactly one backlog task in this repository.",
    "",
    `Task key: ${issue.key}`,
    `Project: ${config.sonarProjectKey}`,
    `File: ${issue.file}`,
    `Title: ${issue.message}`,
    `Message: ${issue.message}`
  ];
  const description = typeof issue.description === "string" ? issue.description.trim() : "";
  if (description) {
    lines.push(`Description: ${description}`);
  }
  const criteria = Array.isArray(issue.acceptanceCriteria)
    ? issue.acceptanceCriteria.filter((item) => typeof item === "string" && item.trim() !== "")
    : [];
  if (criteria.length > 0) {
    lines.push("", "Acceptance criteria:", ...criteria.map((item) => `- ${item}`));
  }
  lines.push(
    "",
    "Constraints:",
    "- Implement the task described above.",
    "- Add or update unit tests covering the implementation.",
    "- Keep changes focused so local tests, build, and the SonarQube quality gate pass.",
    "- Do not commit, push, or create branches."
  );
  return lines.join("\n");
}

export function buildTirionPrompt(issue, config) {
  if (issue.type === BUILD_TASK_TYPE) {
    return buildTaskPrompt(issue, config);
  }
  return [
    "Fix exactly one SonarQube issue in this repository.",
    "",
    `Issue key: ${issue.key}`,
    `Project: ${config.sonarProjectKey}`,
    `Rule: ${issue.rule}`,
    `Severity: ${issue.severity}`,
    `Type: ${issue.type}`,
    `File: ${issue.file}`,
    `Line: ${issue.line ?? "unknown"}`,
    `Message: ${issue.message}`,
    "",
    "Constraints:",
    "- Make the smallest safe change that resolves this issue.",
    "- Do not modify unrelated files or behavior.",
    "- Add or update unit tests covering the changed lines when practical so local checks, build, and SonarQube new-code coverage pass.",
    "- Do not commit, push, or create branches.",
    "- If the issue cannot be fixed safely, make no changes and explain why."
  ].join("\n");
}

export async function defaultTirionRunner({ config, workspaceRoot, runId, issue, prompt }) {
  const args = [
    "--prompt",
    prompt,
    "--cd",
    workspaceRoot,
    "--access",
    config.tirionAccess,
    "--prompt-permission-mode",
    config.tirionPermissionMode
  ];
  const result = await runExecutable({
    command: config.tirionCommand,
    args,
    cwd: workspaceRoot,
    timeoutMs: config.tirionTimeoutMs
  });
  const logPath = join(config.runsDir, runId, "tirion", `${safeIssueKey(issue.key)}.log`);
  atomicWriteText(
    logPath,
    [
      `command: ${config.tirionCommand} ${args.map((arg) => JSON.stringify(arg)).join(" ")}`,
      `exitCode: ${result.exitCode ?? "null"}`,
      `timedOut: ${Boolean(result.timedOut)}`,
      `error: ${result.error ?? ""}`,
      "--- stdout ---",
      result.stdout ?? "",
      "--- stderr ---",
      result.stderr ?? "",
      ""
    ].join("\n")
  );
  return { ...result, logPath };
}

function issueSummary(issue) {
  return {
    key: issue.key,
    rule: issue.rule,
    severity: issue.severity,
    type: issue.type,
    file: issue.file,
    line: issue.line ?? null,
    message: issue.message,
    rank: issue.rank ?? null
  };
}

function completedOutcome(issue, existing) {
  if (existing?.outcome) {
    return existing.outcome;
  }
  return {
    ...issueSummary(issue),
    reason: existing?.reason ?? "Previously processed.",
    reverted: existing?.reverted ?? existing?.status === "rejected",
    gate: existing?.gate ?? null,
    finishedAt: existing?.finishedAt ?? existing?.updatedAt ?? null
  };
}

function logSafely(logEvent, record) {
  if (typeof logEvent === "function") {
    logEvent(record);
  }
}

function captureFixDiff(backupDir, workspaceRoot, relativeFile) {
  if (!relativeFile) {
    return null;
  }
  const beforePath = join(backupDir, "files", relativeFile);
  const afterPath = join(workspaceRoot, relativeFile);
  if (!existsSync(afterPath)) {
    return null;
  }
  try {
    const beforeText = existsSync(beforePath) ? readFileSync(beforePath, "utf8") : "";
    const afterText = readFileSync(afterPath, "utf8");
    return buildUnifiedDiffSnippet({ beforeText, afterText, filePath: relativeFile });
  } catch {
    return null;
  }
}

async function skipCompletedBuildTask({ issue, memory, runId, progress, config, memorySkipped, logEvent }) {
  if (!memory || issue.type !== BUILD_TASK_TYPE) {
    return false;
  }
  const prior = await memory.findPriorCompletion({ issueKey: issue.key, excludeRunId: runId });
  if (!prior) {
    return false;
  }
  const reason = `Previously completed in shift ${prior.runId}.`;
  const outcome = {
    ...issueSummary(issue),
    priorRunId: prior.runId,
    reason,
    finishedAt: nowIso()
  };
  progress.issues[issue.key] = {
    ...issueSummary(issue),
    status: "memory_skipped",
    priorRunId: prior.runId,
    reason,
    outcome,
    finishedAt: outcome.finishedAt
  };
  saveProgress(config, runId, progress);
  memorySkipped.push(outcome);
  logSafely(logEvent, { kind: "issue.memory_skipped", issueKey: issue.key, priorRunId: prior.runId });
  return true;
}

function recoverInterruptedIssue({ issue, existing, workspaceRoot, snapshotRestorer, progress, config, runId, rejected, logEvent }) {
  const snapshotDir = existing?.snapshotDir;
  if (!snapshotDir || !existsSync(join(snapshotDir, "manifest.json"))) {
    return true;
  }
  try {
    snapshotRestorer({ workspaceRoot, backupDir: snapshotDir });
    logSafely(logEvent, { kind: "issue.recovered", issueKey: issue.key, snapshotDir });
    return true;
  } catch (error) {
    const reason = `Could not restore interrupted snapshot: ${error instanceof Error ? error.message : String(error)}`;
    const outcome = {
      ...issueSummary(issue),
      reason,
      reverted: false,
      gate: null,
      finishedAt: nowIso()
    };
    progress.issues[issue.key] = {
      ...existing,
      status: "rejected",
      reason,
      reverted: false,
      outcome,
      finishedAt: outcome.finishedAt
    };
    saveProgress(config, runId, progress);
    rejected.push(outcome);
    logSafely(logEvent, { kind: "issue.reverted", issueKey: issue.key, reason, reverted: false });
    return false;
  }
}

function formatFailureReason(label, result, timeoutMs) {
  if (result.timedOut) {
    return `${label} timed out after ${timeoutMs}ms.`;
  }
  if (result.error) {
    return `${label} failed: ${result.error}`;
  }
  return `${label} exited with code ${result.exitCode ?? "unknown"}.`;
}

export async function runFixLoop({
  config,
  workspaceRoot,
  runId,
  triage,
  memory = null,
  skipPriorRejections = true,
  logEvent,
  tirionRunner = defaultTirionRunner,
  localCheckRunner = runShellCommand,
  gateChecker = checkQualityGate,
  snapshotCreator = createSnapshot,
  snapshotRestorer = restoreSnapshot
}) {
  const progress = loadProgress(config, runId);
  const fixed = [];
  const rejected = [];
  const memorySkipped = [];
  const humanAttention = [...(triage.humanAttention ?? [])];

  if (triage.error) {
    humanAttention.unshift({
      key: "SONAR-TRIAGE",
      rule: "sonar-api",
      severity: "BLOCKER",
      type: "OPERATIONAL",
      file: null,
      line: null,
      message: triage.error,
      reason: `Live SonarQube triage failed: ${triage.error}`
    });
  }

  const safeIssues = (triage.safeIssues ?? triage.issues ?? []).filter((issue) => issue.safe !== false);
  const maxAttempts = Number.isInteger(config.maxIssuesPerShift) && config.maxIssuesPerShift > 0
    ? config.maxIssuesPerShift
    : Infinity;
  let attemptsThisShift = 0;
  logSafely(logEvent, {
    kind: "fix.loop.started",
    mode: triage.mode ?? null,
    source: triage.source ?? null,
    safeIssueCount: safeIssues.length,
    maxIssuesPerShift: maxAttempts === Infinity ? null : maxAttempts
  });

  for (const issue of safeIssues) {
    const existing = progress.issues[issue.key];

    if (existing?.status === "fixed") {
      fixed.push(completedOutcome(issue, existing));
      logSafely(logEvent, { kind: "issue.skipped", issueKey: issue.key, previousStatus: "fixed" });
      continue;
    }
    if (existing?.status === "rejected") {
      rejected.push(completedOutcome(issue, existing));
      logSafely(logEvent, { kind: "issue.skipped", issueKey: issue.key, previousStatus: "rejected" });
      continue;
    }
    if (existing?.status === "memory_skipped") {
      memorySkipped.push(completedOutcome(issue, existing));
      logSafely(logEvent, { kind: "issue.skipped", issueKey: issue.key, previousStatus: "memory_skipped" });
      continue;
    }

    if (existing?.status === "in_progress") {
      const ok = recoverInterruptedIssue({
        issue,
        existing,
        workspaceRoot,
        snapshotRestorer,
        progress,
        config,
        runId,
        rejected,
        logEvent
      });
      if (!ok) {
        continue;
      }
    }

    if (await skipCompletedBuildTask({ issue, memory, runId, progress, config, memorySkipped, logEvent })) {
      continue;
    }

    const targetPath = issue.file ? join(workspaceRoot, issue.file) : null;
    const preFixSha256 = hashFileIfExists(targetPath);
    const rejectionFingerprint = preFixSha256 ?? (issue.type === BUILD_TASK_TYPE ? "missing" : null);

    if (memory && skipPriorRejections && rejectionFingerprint) {
      const prior = await memory.findPriorRejection({
        issueKey: issue.key,
        fileSha256: rejectionFingerprint,
        excludeRunId: runId
      });
      if (prior) {
        const outcome = {
          ...issueSummary(issue),
          fileSha256: rejectionFingerprint,
          priorRunId: prior.runId,
          reason: prior.reason,
          finishedAt: nowIso()
        };
        progress.issues[issue.key] = {
          ...issueSummary(issue),
          status: "memory_skipped",
          priorRunId: prior.runId,
          fileSha256: rejectionFingerprint,
          reason: prior.reason,
          outcome,
          finishedAt: outcome.finishedAt
        };
        saveProgress(config, runId, progress);
        memorySkipped.push(outcome);
        logSafely(logEvent, {
          kind: "issue.memory_skipped",
          issueKey: issue.key,
          priorRunId: prior.runId,
          fileSha256: rejectionFingerprint
        });
        continue;
      }
    }

    if (attemptsThisShift >= maxAttempts) {
      logSafely(logEvent, {
        kind: "issue.deferred_budget",
        issueKey: issue.key,
        maxIssuesPerShift: maxAttempts
      });
      continue;
    }
    attemptsThisShift += 1;

    const attemptStartMs = Date.now();
    const startedAt = nowIso();
    progress.issues[issue.key] = {
      ...issueSummary(issue),
      status: "in_progress",
      startedAt,
      updatedAt: startedAt
    };
    saveProgress(config, runId, progress);
    logSafely(logEvent, {
      kind: "fix.started",
      issueKey: issue.key,
      rule: issue.rule,
      severity: issue.severity,
      file: issue.file,
      line: issue.line ?? null
    });

    const backupDir = join(config.stateDir, "backups", runId, safeIssueKey(issue.key));
    let snapshot;
    try {
      snapshot = snapshotCreator({ workspaceRoot, backupDir });
    } catch (error) {
      const reason = `Could not snapshot workspace before fix: ${error instanceof Error ? error.message : String(error)}`;
      const outcome = {
        ...issueSummary(issue),
        reason,
        reverted: true,
        gate: null,
        finishedAt: nowIso()
      };
      progress.issues[issue.key] = {
        ...progress.issues[issue.key],
        status: "rejected",
        reason,
        reverted: true,
        outcome,
        finishedAt: outcome.finishedAt
      };
      saveProgress(config, runId, progress);
      rejected.push(outcome);
      logSafely(logEvent, { kind: "issue.reverted", issueKey: issue.key, reason, reverted: true });
      continue;
    }

    progress.issues[issue.key] = {
      ...progress.issues[issue.key],
      snapshotDir: snapshot.backupDir
    };
    saveProgress(config, runId, progress);

    const prompt = buildTirionPrompt(issue, config);
    logSafely(logEvent, { kind: "tirion.started", issueKey: issue.key, command: config.tirionCommand });
    const tirionStarted = Date.now();
    let tirionResult;
    try {
      tirionResult = await tirionRunner({
        config,
        workspaceRoot,
        runId,
        issue,
        prompt,
        backupDir: snapshot.backupDir
      });
    } catch (error) {
      tirionResult = {
        ok: false,
        exitCode: null,
        timedOut: false,
        stdout: "",
        stderr: "",
        error: error instanceof Error ? error.message : String(error)
      };
    }
    logSafely(logEvent, {
      kind: "tirion.finished",
      issueKey: issue.key,
      ok: Boolean(tirionResult.ok),
      exitCode: tirionResult.exitCode ?? null,
      timedOut: Boolean(tirionResult.timedOut),
      durationMs: Date.now() - tirionStarted,
      logPath: tirionResult.logPath ?? null,
      error: tirionResult.error ?? null
    });

    const reject = async (reason, details = {}) => {
      let reverted = true;
      let restoreError = null;
      try {
        snapshotRestorer({ workspaceRoot, backupDir: snapshot.backupDir });
      } catch (error) {
        reverted = false;
        restoreError = error instanceof Error ? error.message : String(error);
      }
      const finalReason = restoreError ? `${reason} Snapshot restore failed: ${restoreError}` : reason;
      const outcome = {
        ...issueSummary(issue),
        reason: finalReason,
        reverted,
        restoreError,
        gate: details.gate ?? null,
        durationMs: Date.now() - attemptStartMs,
        tirion: {
          exitCode: tirionResult.exitCode ?? null,
          timedOut: Boolean(tirionResult.timedOut),
          logPath: tirionResult.logPath ?? null
        },
        finishedAt: nowIso()
      };
      progress.issues[issue.key] = {
        ...progress.issues[issue.key],
        status: "rejected",
        reason: finalReason,
        reverted,
        gate: outcome.gate,
        outcome,
        finishedAt: outcome.finishedAt
      };
      saveProgress(config, runId, progress);
      rejected.push(outcome);
      if (memory && rejectionFingerprint) {
        await memory.saveIssueOutcome({
          runId,
          issue,
          status: "rejected",
          fileSha256: rejectionFingerprint,
          reason: finalReason,
          gateStatus: outcome.gate?.status ?? null
        });
      }
      logSafely(logEvent, {
        kind: "issue.reverted",
        issueKey: issue.key,
        reason: finalReason,
        reverted,
        restoreError
      });
    };

    if (!tirionResult.ok) {
      await reject(formatFailureReason("Tirion", tirionResult, config.tirionTimeoutMs));
      continue;
    }

    logSafely(logEvent, {
      kind: "local.check.started",
      issueKey: issue.key,
      command: config.localCheckCommand
    });
    let localResult;
    try {
      localResult = await localCheckRunner({
        command: config.localCheckCommand,
        cwd: workspaceRoot,
        env: { SONAR_TOKEN: "" },
        workspaceRoot,
        timeoutMs: config.localCheckTimeoutMs,
        config,
        runId,
        issue
      });
    } catch (error) {
      localResult = {
        ok: false,
        exitCode: null,
        timedOut: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
    logSafely(logEvent, {
      kind: "local.check.finished",
      issueKey: issue.key,
      ok: Boolean(localResult.ok),
      exitCode: localResult.exitCode ?? null,
      timedOut: Boolean(localResult.timedOut)
    });

    if (!localResult.ok) {
      const reason = localResult.timedOut
        ? `Local checks timed out after ${config.localCheckTimeoutMs}ms.`
        : localResult.error
          ? `Local checks failed: ${localResult.error}`
          : `Local checks failed with exit code ${localResult.exitCode ?? "unknown"}.`;
      await reject(reason, { localCheck: localResult });
      continue;
    }

    logSafely(logEvent, { kind: "gate.started", issueKey: issue.key, mode: config.sonarToken ? "live" : "sample" });
    let gate;
    try {
      gate = await gateChecker({
        config,
        workspaceRoot,
        runId,
        issue,
        localCheckPassed: Boolean(localResult.ok),
        localCheck: localResult
      });
    } catch (error) {
      gate = {
        passed: false,
        mode: config.sonarToken ? "live" : "sample",
        status: "ERROR",
        reason: `Quality gate check failed: ${error instanceof Error ? error.message : String(error)}`
      };
    }
    logSafely(logEvent, {
      kind: "gate.checked",
      issueKey: issue.key,
      passed: Boolean(gate.passed),
      mode: gate.mode ?? null,
      status: gate.status ?? null,
      reason: gate.reason ?? null
    });

    if (!gate.passed) {
      await reject(gate.reason || `Quality gate ${gate.status ?? "failed"}.`, { gate });
      continue;
    }

    const diff = captureFixDiff(snapshot.backupDir, workspaceRoot, issue.file);
    const outcome = {
      ...issueSummary(issue),
      gate,
      diff,
      durationMs: Date.now() - attemptStartMs,
      tirion: {
        exitCode: tirionResult.exitCode ?? 0,
        logPath: tirionResult.logPath ?? null
      },
      finishedAt: nowIso()
    };
    progress.issues[issue.key] = {
      ...progress.issues[issue.key],
      status: "fixed",
      gate,
      outcome,
      finishedAt: outcome.finishedAt
    };
    saveProgress(config, runId, progress);
    fixed.push(outcome);
    if (memory) {
      const fileSha256 = preFixSha256 ?? hashFileIfExists(targetPath);
      await memory.saveIssueOutcome({
        runId,
        issue,
        status: "fixed",
        fileSha256: fileSha256 ?? "created",
        gateStatus: gate.status ?? "OK"
      });
    }
    logSafely(logEvent, {
      kind: "issue.kept",
      issueKey: issue.key,
      gateStatus: gate.status ?? null,
      mode: gate.mode ?? null
    });
  }

  logSafely(logEvent, {
    kind: "fix.loop.finished",
    fixed: fixed.length,
    rejected: rejected.length,
    memorySkipped: memorySkipped.length,
    humanAttention: humanAttention.length
  });

  return {
    runId,
    mode: triage.mode ?? null,
    source: triage.source ?? null,
    notice: triage.notice ?? null,
    projectKey: triage.projectKey ?? config.sonarProjectKey,
    hostUrl: triage.hostUrl ?? config.sonarHostUrl,
    error: triage.error ?? null,
    generatedAt: nowIso(),
    fixed,
    rejected,
    memorySkipped,
    humanAttention,
    issues: triage.issues ?? []
  };
}
