import { join } from "node:path";
import { runShellCommand } from "./command.js";
import { atomicWriteText, nowIso } from "./logging.js";
import { safeIssueKey } from "./snapshot.js";

const DEFAULT_FETCH_TIMEOUT_MS = 15_000;

export function isSampleMode(config) {
  return !config.sonarToken;
}

function sonarUrl(config, path, params = {}) {
  const url = new URL(`${config.sonarHostUrl.replace(/\/+$/, "")}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  return url;
}

export async function fetchSonarJson(config, path, params = {}, { fetchImpl = fetch, timeoutMs = DEFAULT_FETCH_TIMEOUT_MS } = {}) {
  if (!config.sonarToken) {
    throw new Error("SONAR_TOKEN is required for live SonarQube API calls");
  }
  const response = await fetchImpl(sonarUrl(config, path, params), {
    headers: {
      Authorization: `Bearer ${config.sonarToken}`,
      Accept: "application/json"
    },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) {
    const statusText = response.statusText ? ` ${response.statusText}` : "";
    throw new Error(`SonarQube API ${path} failed with HTTP ${response.status}${statusText}`);
  }
  return response.json();
}

export async function getQualityGateStatus(config, options = {}) {
  const body = await fetchSonarJson(
    config,
    "/api/qualitygates/project_status",
    { projectKey: config.sonarProjectKey, organization: config.sonarOrganization },
    options
  );
  const projectStatus = body.projectStatus ?? {};
  return {
    status: String(projectStatus.status ?? "UNKNOWN"),
    conditions: Array.isArray(projectStatus.conditions) ? projectStatus.conditions : [],
    ignoredConditions: Boolean(projectStatus.ignoredConditions)
  };
}

export async function getLatestAnalysis(config, options = {}) {
  const body = await fetchSonarJson(
    config,
    "/api/project_analyses/search",
    { project: config.sonarProjectKey, ps: 1, organization: config.sonarOrganization },
    options
  );
  const analyses = Array.isArray(body.analyses) ? body.analyses : [];
  const latest = analyses[0];
  if (!latest) {
    return null;
  }
  return {
    key: String(latest.key ?? ""),
    date: latest.date ?? null,
    revision: latest.revision ?? null
  };
}

export function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function analysisLogPath(config, runId, issueKey) {
  return join(config.runsDir, runId, "sonar-analysis", `${safeIssueKey(issueKey)}.log`);
}

export async function checkQualityGate({
  config,
  workspaceRoot,
  runId,
  issue,
  localCheckPassed,
  runCommand = runShellCommand,
  fetchImpl = fetch,
  sleep = defaultSleep
}) {
  const checkedAt = nowIso();

  if (isSampleMode(config)) {
    return {
      passed: Boolean(localCheckPassed),
      mode: "sample",
      status: localCheckPassed ? "OK" : "ERROR",
      reason: localCheckPassed
        ? "Sample mode: local checks used as gate proxy because no SONAR_TOKEN is configured."
        : "Sample mode: local checks failed.",
      simulated: true,
      checkedAt
    };
  }

  if (!localCheckPassed) {
    return {
      passed: false,
      mode: "live",
      status: "SKIPPED",
      reason: "Local checks failed before the SonarQube gate could be checked.",
      checkedAt
    };
  }

  let baseline;
  try {
    baseline = await getLatestAnalysis(config, { fetchImpl });
  } catch (error) {
    return {
      passed: false,
      mode: "live",
      status: "ERROR",
      reason: `Could not read pre-fix SonarQube analysis: ${error instanceof Error ? error.message : String(error)}`,
      checkedAt
    };
  }

  const analysis = await runCommand({
    command: config.sonarAnalysisCommand,
    cwd: workspaceRoot,
    timeoutMs: config.sonarAnalysisTimeoutMs
  });
  atomicWriteText(
    analysisLogPath(config, runId, issue?.key),
    [
      `command: ${config.sonarAnalysisCommand}`,
      `exitCode: ${analysis.exitCode ?? "null"}`,
      `timedOut: ${Boolean(analysis.timedOut)}`,
      `error: ${analysis.error ?? ""}`,
      "--- stdout ---",
      analysis.stdout ?? "",
      "--- stderr ---",
      analysis.stderr ?? "",
      ""
    ].join("\n")
  );

  if (!analysis.ok) {
    const detail = analysis.timedOut
      ? "timed out"
      : analysis.error
        ? analysis.error
        : `exited with code ${analysis.exitCode ?? "unknown"}`;
    return {
      passed: false,
      mode: "live",
      status: "ANALYSIS_FAILED",
      reason: `SonarQube analysis command failed (${detail}).`,
      analysis: { exitCode: analysis.exitCode, timedOut: Boolean(analysis.timedOut) },
      checkedAt
    };
  }

  const deadline = Date.now() + config.sonarGateTimeoutMs;
  while (true) {
    try {
      const latest = await getLatestAnalysis(config, { fetchImpl });
      const fresh = latest && (!baseline || latest.key !== baseline.key || latest.date !== baseline.date);
      if (fresh) {
        const gate = await getQualityGateStatus(config, { fetchImpl });
        if (gate.status === "OK") {
          return {
            passed: true,
            mode: "live",
            status: "OK",
            reason: "SonarQube quality gate passed after a fresh analysis.",
            analysisKey: latest.key,
            conditions: gate.conditions,
            checkedAt
          };
        }
        return {
          passed: false,
          mode: "live",
          status: gate.status,
          reason: `SonarQube quality gate is ${gate.status}.`,
          analysisKey: latest.key,
          conditions: gate.conditions,
          checkedAt
        };
      }
    } catch (error) {
      return {
        passed: false,
        mode: "live",
        status: "ERROR",
        reason: `Quality gate check failed: ${error instanceof Error ? error.message : String(error)}`,
        checkedAt
      };
    }

    if (Date.now() >= deadline) {
      return {
        passed: false,
        mode: "live",
        status: "TIMEOUT",
        reason: `Timed out after ${config.sonarGateTimeoutMs}ms waiting for a fresh SonarQube analysis.`,
        checkedAt
      };
    }
    await sleep(config.sonarGatePollMs);
  }
}
