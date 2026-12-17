import { existsSync } from "node:fs";
import { join } from "node:path";
import { runExecutable, runShellCommand } from "./command.js";
import { checkQualityGate } from "./gate.js";
import { atomicWriteJson, atomicWriteText, nowIso, readJsonFile } from "./logging.js";
import { SAMPLE_MODE_NOTICE } from "./sonar.js";
import { createSnapshot, restoreSnapshot, safeIssueKey } from "./snapshot.js";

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

export function buildTirionPrompt(issue, config) {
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

export async function runFixLoop({
  config,
  workspaceRoot,
  runId,
  triage,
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
  logSafely(logEvent, {
    kind: "fix.loop.started",
    mode: triage.mode ?? null,
    source: triage.source ?? null,
    safeIssueCount: safeIssues.length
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

    if (existing?.status === "in_progress") {
      const snapshotDir = existing.snapshotDir;
      if (snapshotDir && existsSync(join(snapshotDir, "manifest.json"))) {
        try {
          snapshotRestorer({ workspaceRoot, backupDir: snapshotDir });
          logSafely(logEvent, { kind: "issue.recovered", issueKey: issue.key, snapshotDir });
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
          continue;
        }
      }
    }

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

    const reject = (reason, details = {}) => {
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
      logSafely(logEvent, {
        kind: "issue.reverted",
        issueKey: issue.key,
        reason: finalReason,
        reverted,
        restoreError
      });
    };

    if (!tirionResult.ok) {
      const reason = tirionResult.timedOut
        ? `Tirion timed out after ${config.tirionTimeoutMs}ms.`
        : tirionResult.error
          ? `Tirion failed: ${tirionResult.error}`
          : `Tirion exited with code ${tirionResult.exitCode ?? "unknown"}.`;
      reject(reason);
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
      reject(reason, { localCheck: localResult });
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
      reject(gate.reason || `Quality gate ${gate.status ?? "failed"}.`, { gate });
      continue;
    }

    const outcome = {
      ...issueSummary(issue),
      gate,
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
    humanAttention,
    issues: triage.issues ?? []
  };
}

function escapeCell(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

function issueLocation(issue) {
  if (!issue.file) {
    return "no local location";
  }
  return issue.line ? `${issue.file}:${issue.line}` : issue.file;
}

function issueHeadline(issue) {
  return `**${issue.key}** — [${issue.severity}/${issue.type}] \`${issue.rule}\` at \`${issueLocation(issue)}\` — ${issue.message}`;
}

export function buildMorningReport(result, meta = {}) {
  const mode = result.mode ?? meta.mode ?? "unknown";
  const source = result.source ?? meta.source ?? "unknown";
  const notice = result.notice ?? meta.notice ?? null;
  const projectKey = result.projectKey ?? meta.projectKey ?? "unknown";
  const hostUrl = result.hostUrl ?? meta.hostUrl ?? "unknown";
  const runId = result.runId ?? meta.runId ?? "unknown";
  const workspaceRoot = meta.workspaceRoot ?? "unknown";
  const generatedAt = result.generatedAt ?? meta.generatedAt ?? nowIso();
  const fixed = result.fixed ?? [];
  const rejected = result.rejected ?? [];
  const humanAttention = result.humanAttention ?? [];
  const issues = result.issues ?? [];

  const lines = ["# Morning SonarQube Fix Report", ""];

  if (mode === "sample") {
    const sampleNotice = (notice ?? SAMPLE_MODE_NOTICE).replace(/^Sample mode:\s*/i, "");
    lines.push(
      `> **Sample mode:** ${sampleNotice} Quality gate checks used the sample-mode local gate proxy.`
    );
  } else if (result.error) {
    lines.push(
      `> **Live mode:** Issues were requested from SonarQube (${hostUrl}, project ${projectKey}), but triage failed: ${result.error}`
    );
  } else {
    lines.push(`> **Live mode:** Issues fetched from SonarQube (${hostUrl}, project ${projectKey}).`);
  }

  lines.push(
    "",
    `- **Run:** ${runId}`,
    `- **Workspace:** ${workspaceRoot}`,
    `- **Project:** ${projectKey}`,
    `- **Issue source:** ${source}`,
    `- **Mode:** ${mode}`,
    `- **Generated at:** ${generatedAt}`,
    "",
    "## Summary",
    "",
    `Fixed: ${fixed.length}; rejected: ${rejected.length}; needs human attention: ${humanAttention.length}; ranked issues: ${issues.length}.`,
    "",
    "## Issues Fixed",
    ""
  );

  if (fixed.length === 0) {
    lines.push("- None.");
  } else {
    for (const issue of fixed) {
      const gate = issue.gate ?? {};
      lines.push(
        `- ${issueHeadline(issue)}`,
        `  - Gate: **${gate.status ?? "unknown"}** (${gate.mode ?? "unknown"}): ${gate.reason ?? "no gate detail"}`
      );
    }
  }

  lines.push("", "## Issues Rejected and Why", "");
  if (rejected.length === 0) {
    lines.push("- None.");
  } else {
    for (const issue of rejected) {
      lines.push(
        `- ${issueHeadline(issue)}`,
        `  - Reason: ${issue.reason ?? "unknown"}. Change reverted: ${issue.reverted ? "yes" : "no"}.`
      );
    }
  }

  lines.push("", "## Needs Human Attention", "");
  if (humanAttention.length === 0) {
    lines.push("- None.");
  } else {
    for (const issue of humanAttention) {
      lines.push(`- ${issueHeadline(issue)} — ${issue.reason ?? issue.unsafeReason ?? "review required"}`);
    }
  }

  lines.push("", "## Triage Ranking", "");
  if (issues.length === 0) {
    lines.push("- No issues were returned.");
  } else {
    lines.push(
      "| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |",
      "| --- | --- | --- | --- | --- | --- | --- | --- |"
    );
    for (const issue of issues) {
      lines.push(
        `| ${issue.rank ?? ""} | ${escapeCell(issue.key)} | ${escapeCell(issue.severity)} | ${escapeCell(issue.type)} | ${
          issue.safe ? "yes" : "no"
        } | ${escapeCell(issueLocation(issue))} | ${escapeCell(issue.rule)} | ${escapeCell(issue.message)} |`
      );
    }
  }

  return lines.join("\n");
}
