import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const DEFAULT_SCHEDULE_HOUR_UTC = 2;
export const WORKSPACE_ID = "nightly-sonar-fix";
export const DEFAULT_SONAR_HOST_URL = "https://sonarcloud.io";
export const DEFAULT_SONAR_GATE_TIMEOUT_MS = 120_000;
export const DEFAULT_SONAR_GATE_POLL_MS = 3_000;
export const DEFAULT_SONAR_ANALYSIS_TIMEOUT_MS = 300_000;
export const DEFAULT_TIRION_TIMEOUT_MS = 300_000;
export const DEFAULT_LOCAL_CHECK_TIMEOUT_MS = 120_000;
export const DEFAULT_TIRION_PERMISSION_MODE = "allow-and-record";
export const DEFAULT_TIRION_ACCESS = "workspace";

export function loadDotEnv(envFile = resolve(process.cwd(), ".env")) {
  if (existsSync(envFile) && typeof process.loadEnvFile === "function") {
    process.loadEnvFile(envFile);
  }
}

export function readSonarProjectKey(workspaceRoot) {
  const filePath = join(workspaceRoot, "sonar-project.properties");
  if (!existsSync(filePath)) {
    return undefined;
  }
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const match = /^sonar\.projectKey\s*=\s*(\S.*)$/.exec(trimmed);
    if (match) {
      return match[1].trim();
    }
  }
  return undefined;
}

function nonNegativeInteger(value, fallback, name) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`${name} must be a non-negative integer, got ${value}`);
  }
  return parsed;
}

function positiveInteger(value, fallback, name) {
  if (value === undefined || value === null || value === "") {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer, got ${value}`);
  }
  return parsed;
}

export function resolveConfig(overrides = {}) {
  const env = overrides.env ?? process.env;
  const workspaceRoot = resolve(overrides.workspaceRoot ?? env.OMEGA_WORKSPACE_ROOT ?? process.cwd());
  const runsDir = resolve(workspaceRoot, overrides.runsDir ?? env.OMEGA_RUNS_DIR ?? "runs");
  const stateDir = resolve(workspaceRoot, overrides.stateDir ?? env.OMEGA_STATE_DIR ?? ".omega-state");
  const scheduleFile = resolve(workspaceRoot, overrides.scheduleFile ?? env.OMEGA_SCHEDULE_FILE ?? "schedule.json");
  const rawBacklogFile = overrides.backlogFile ?? env.NIGHT_SHIFT_BACKLOG_FILE;
  const backlogFile =
    rawBacklogFile && String(rawBacklogFile).trim()
      ? resolve(workspaceRoot, String(rawBacklogFile).trim())
      : null;
  const rawHour = overrides.scheduleHourUtc ?? env.OMEGA_SCHEDULE_HOUR_UTC ?? DEFAULT_SCHEDULE_HOUR_UTC;
  const scheduleHourUtc = Number(rawHour);

  if (!Number.isInteger(scheduleHourUtc) || scheduleHourUtc < 0 || scheduleHourUtc > 23) {
    throw new Error(`OMEGA_SCHEDULE_HOUR_UTC must be an integer from 0 to 23, got ${rawHour}`);
  }

  const sonarToken = overrides.sonarToken ?? env.SONAR_TOKEN ?? "";
  let sonarHostUrl = String(overrides.sonarHostUrl ?? env.SONAR_HOST_URL ?? DEFAULT_SONAR_HOST_URL);
  while (sonarHostUrl.endsWith("/")) {
    sonarHostUrl = sonarHostUrl.slice(0, -1);
  }
  const sonarProjectKey =
    overrides.sonarProjectKey ??
    env.SONAR_PROJECT_KEY ??
    readSonarProjectKey(workspaceRoot) ??
    "titodoni_rondamalam";
  const sonarOrganization = overrides.sonarOrganization ?? env.SONAR_ORGANIZATION ?? "";
  const sonarAnalysisCommand = overrides.sonarAnalysisCommand ?? env.SONAR_ANALYSIS_COMMAND ?? "sonar-scanner";
  const tirionCommand = overrides.tirionCommand ?? env.TIRION_COMMAND ?? "tirion";
  const tirionPermissionMode =
    overrides.tirionPermissionMode ?? env.TIRION_PERMISSION_MODE ?? DEFAULT_TIRION_PERMISSION_MODE;
  const tirionAccess = overrides.tirionAccess ?? env.TIRION_ACCESS ?? DEFAULT_TIRION_ACCESS;
  const localCheckCommand = overrides.localCheckCommand ?? env.LOCAL_CHECK_COMMAND ?? "npm run check";
  const morningWebhookUrl = String(overrides.morningWebhookUrl ?? env.MORNING_WEBHOOK_URL ?? "").trim();
  const liveModel = String(overrides.liveModel ?? env.OMEGA_LIVE_MODEL ?? "").trim();

  return {
    workspaceRoot,
    runsDir,
    stateDir,
    scheduleFile,
    backlogFile,
    scheduleHourUtc,
    modelEnv: env,
    liveModel,
    morningWebhookUrl,
    sonarToken: String(sonarToken),
    sonarHostUrl,
    sonarProjectKey: String(sonarProjectKey),
    sonarOrganization: String(sonarOrganization),
    sonarAnalysisCommand: String(sonarAnalysisCommand),
    sonarGateTimeoutMs: positiveInteger(
      overrides.sonarGateTimeoutMs ?? env.SONAR_GATE_TIMEOUT_MS,
      DEFAULT_SONAR_GATE_TIMEOUT_MS,
      "SONAR_GATE_TIMEOUT_MS"
    ),
    sonarGatePollMs: positiveInteger(
      overrides.sonarGatePollMs ?? env.SONAR_GATE_POLL_MS,
      DEFAULT_SONAR_GATE_POLL_MS,
      "SONAR_GATE_POLL_MS"
    ),
    sonarAnalysisTimeoutMs: positiveInteger(
      overrides.sonarAnalysisTimeoutMs ?? env.SONAR_ANALYSIS_TIMEOUT_MS,
      DEFAULT_SONAR_ANALYSIS_TIMEOUT_MS,
      "SONAR_ANALYSIS_TIMEOUT_MS"
    ),
    tirionCommand: String(tirionCommand),
    tirionTimeoutMs: positiveInteger(
      overrides.tirionTimeoutMs ?? env.TIRION_TIMEOUT_MS,
      DEFAULT_TIRION_TIMEOUT_MS,
      "TIRION_TIMEOUT_MS"
    ),
    tirionPermissionMode: String(tirionPermissionMode),
    tirionAccess: String(tirionAccess),
    localCheckCommand: String(localCheckCommand),
    localCheckTimeoutMs: positiveInteger(
      overrides.localCheckTimeoutMs ?? env.LOCAL_CHECK_TIMEOUT_MS,
      DEFAULT_LOCAL_CHECK_TIMEOUT_MS,
      "LOCAL_CHECK_TIMEOUT_MS"
    ),
    maxIssuesPerShift: nonNegativeInteger(
      overrides.maxIssuesPerShift ?? env.MAX_ISSUES_PER_SHIFT,
      0,
      "MAX_ISSUES_PER_SHIFT"
    )
  };
}
