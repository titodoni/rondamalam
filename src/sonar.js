import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { nowIso } from "./logging.js";
import { sonarUrl } from "./sonar-url.js";

export const SAMPLE_MODE_NOTICE =
  "Sample mode: no SonarQube token configured; issues came from the bundled sample list, not live SonarQube.";

export const SEVERITY_RANK = {
  BLOCKER: 5,
  CRITICAL: 4,
  MAJOR: 3,
  MINOR: 2,
  INFO: 1
};

export const UNSAFE_RULE_KEYS = new Set([
  "javascript:S1523",
  "javascript:S2068",
  "javascript:S2077",
  "javascript:S2245",
  "javascript:S3649",
  "javascript:S4426",
  "javascript:S4830",
  "javascript:S5542",
  "typescript:S1523",
  "typescript:S2068",
  "typescript:S2077",
  "typescript:S2245",
  "typescript:S3649",
  "typescript:S4426",
  "typescript:S4830",
  "typescript:S5542"
]);

const SAFE_TYPES = new Set(["CODE_SMELL", "BUG"]);
const BUILD_TASK_TYPE = "BUILD_TASK";
const DEFAULT_BACKLOG_RULE = "night-shift:build-task";
const COMPLETED_BACKLOG_STATUSES = new Set(["DONE", "COMPLETED"]);
const DEFAULT_PAGE_SIZE = 500;
const DEFAULT_FETCH_TIMEOUT_MS = 15_000;

function componentPath(component, projectKey) {
  if (typeof component !== "string" || component.length === 0) {
    return null;
  }
  const prefix = `${projectKey}:`;
  if (projectKey && component.startsWith(prefix)) {
    return component.slice(prefix.length);
  }
  const colon = component.indexOf(":");
  return colon >= 0 ? component.slice(colon + 1) : component;
}

export function normalizeIssue(raw, projectKey) {
  const file = raw.file ?? componentPath(raw.component, projectKey);
  const rawLine = raw.line ?? raw.textRange?.startLine ?? null;
  const parsedLine = rawLine === null || rawLine === undefined || rawLine === "" ? null : Number(rawLine);

  return {
    key: String(raw.key ?? ""),
    rule: String(raw.rule ?? ""),
    severity: String(raw.severity ?? "INFO").toUpperCase(),
    type: String(raw.type ?? "CODE_SMELL").toUpperCase(),
    component: raw.component ?? null,
    file: file ?? null,
    line: Number.isInteger(parsedLine) ? parsedLine : null,
    message: String(raw.message ?? ""),
    status: String(raw.status ?? "OPEN").toUpperCase()
  };
}

export function loadSampleIssues() {
  const sampleUrl = new URL("./sample-issues.json", import.meta.url);
  const parsed = JSON.parse(readFileSync(sampleUrl, "utf8"));
  if (!Array.isArray(parsed)) {
    throw new Error("Bundled sample issue list must be a JSON array");
  }
  return parsed;
}

function isOpenBacklogTask(raw) {
  if (!raw || typeof raw !== "object") {
    return false;
  }
  const status = String(raw.status ?? "OPEN").toUpperCase();
  return !COMPLETED_BACKLOG_STATUSES.has(status);
}

function normalizeBacklogTask(raw) {
  return {
    key: String(raw.key ?? raw.id ?? ""),
    rule: String(raw.rule ?? DEFAULT_BACKLOG_RULE),
    severity: String(raw.severity ?? "MAJOR").toUpperCase(),
    type: BUILD_TASK_TYPE,
    component: null,
    file: typeof raw.file === "string" ? raw.file : null,
    line: null,
    message: String(raw.message ?? raw.title ?? ""),
    description: String(raw.description ?? ""),
    acceptanceCriteria: Array.isArray(raw.acceptanceCriteria)
      ? raw.acceptanceCriteria.map((item) => String(item))
      : [],
    status: String(raw.status ?? "OPEN").toUpperCase()
  };
}

export function loadBacklogTasks(backlogFile) {
  if (!backlogFile || !existsSync(backlogFile)) {
    return [];
  }
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(backlogFile, "utf8"));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.filter(isOpenBacklogTask).map(normalizeBacklogTask);
}

export async function fetchSonarIssues({
  config,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
  pageSize = DEFAULT_PAGE_SIZE
}) {
  if (!config.sonarToken) {
    throw new Error("SONAR_TOKEN is required for live SonarQube issue fetching");
  }

  const collected = [];
  let page = 1;
  while (true) {
    const url = sonarUrl(config, "/api/issues/search", {
      componentKeys: config.sonarProjectKey,
      resolved: "false",
      ps: pageSize,
      p: page,
      organization: config.sonarOrganization
    });
    const response = await fetchImpl(url, {
      headers: {
        Authorization: `Bearer ${config.sonarToken}`,
        Accept: "application/json"
      },
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (!response.ok) {
      const statusText = response.statusText ? ` ${response.statusText}` : "";
      throw new Error(`SonarQube issue API failed with HTTP ${response.status}${statusText}`);
    }

    const body = await response.json();
    const pageIssues = Array.isArray(body.issues) ? body.issues : [];
    for (const raw of pageIssues) {
      collected.push(normalizeIssue(raw, config.sonarProjectKey));
    }

    const paging = body.paging;
    if (!paging || pageIssues.length === 0) {
      break;
    }
    const total = Number(paging.total ?? collected.length);
    const currentPage = Number(paging.page ?? page);
    const currentPageSize = Number(paging.pageSize ?? pageSize);
    if (collected.length >= total || currentPage * currentPageSize >= total) {
      break;
    }
    page = currentPage + 1;
  }

  return collected;
}

export async function fetchTriageIssues(config, options = {}) {
  if (!config.sonarToken) {
    const issues = loadSampleIssues().map((raw) => normalizeIssue(raw, config.sonarProjectKey));
    return {
      mode: "sample",
      source: "sample",
      tokenConfigured: false,
      notice: SAMPLE_MODE_NOTICE,
      projectKey: config.sonarProjectKey,
      hostUrl: config.sonarHostUrl,
      issues,
      error: null
    };
  }

  try {
    const issues = await fetchSonarIssues({ config, ...options });
    return {
      mode: "live",
      source: "sonar",
      tokenConfigured: true,
      notice: null,
      projectKey: config.sonarProjectKey,
      hostUrl: config.sonarHostUrl,
      issues,
      error: null
    };
  } catch (error) {
    return {
      mode: "live",
      source: "sonar",
      tokenConfigured: true,
      notice: null,
      projectKey: config.sonarProjectKey,
      hostUrl: config.sonarHostUrl,
      issues: [],
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

export function rankIssues(issues) {
  return [...issues]
    .sort((left, right) => {
      const severityDelta = (SEVERITY_RANK[right.severity] ?? 0) - (SEVERITY_RANK[left.severity] ?? 0);
      if (severityDelta !== 0) {
        return severityDelta;
      }
      const fileDelta = String(left.file ?? "").localeCompare(String(right.file ?? ""));
      if (fileDelta !== 0) {
        return fileDelta;
      }
      const lineDelta = (left.line ?? Number.MAX_SAFE_INTEGER) - (right.line ?? Number.MAX_SAFE_INTEGER);
      if (lineDelta !== 0) {
        return lineDelta;
      }
      return String(left.key).localeCompare(String(right.key));
    })
    .map((issue, index) => ({ ...issue, rank: index + 1 }));
}

function workspaceFilePath(file, workspaceRoot) {
  if (isAbsolute(file)) {
    return null;
  }
  const root = resolve(workspaceRoot ?? process.cwd());
  const fullPath = resolve(root, file);
  const relativePath = relative(root, fullPath);
  if (!relativePath || relativePath.startsWith("..") || isAbsolute(relativePath)) {
    return null;
  }
  return fullPath;
}

function securityReason(issue, unsafeRules) {
  if (issue.type === "VULNERABILITY" || issue.type === "SECURITY_HOTSPOT") {
    return "Security issue requires human review.";
  }
  if (unsafeRules.has(issue.rule)) {
    return `Rule ${issue.rule} is on the unsafe-rule denylist.`;
  }
  return null;
}

function classifyBuildTask(issue, workspaceRoot) {
  if (typeof issue.file !== "string" || issue.file.trim() === "") {
    return { safe: false, unsafeReason: "Issue has no local file path." };
  }
  if (!workspaceFilePath(issue.file, workspaceRoot)) {
    return { safe: false, unsafeReason: "Issue file path is outside the workspace." };
  }
  return { safe: true, unsafeReason: null };
}

function classifySonarIssue(issue, workspaceRoot) {
  if (!issue.file) {
    return { safe: false, unsafeReason: "Issue has no local file path." };
  }
  const fullPath = workspaceFilePath(issue.file, workspaceRoot);
  if (!fullPath) {
    return { safe: false, unsafeReason: "Issue file path is outside the workspace." };
  }
  if (!existsSync(fullPath) || !statSync(fullPath).isFile()) {
    return { safe: false, unsafeReason: "Issue file was not found in the workspace." };
  }
  if (!Number.isInteger(issue.line) || issue.line < 1) {
    return { safe: false, unsafeReason: "Issue has no local line number." };
  }
  return { safe: true, unsafeReason: null };
}

export function classifyIssue(issue, { workspaceRoot, unsafeRules = UNSAFE_RULE_KEYS } = {}) {
  const security = securityReason(issue, unsafeRules);
  if (security) {
    return { safe: false, unsafeReason: security };
  }
  if (issue.type === BUILD_TASK_TYPE) {
    return classifyBuildTask(issue, workspaceRoot);
  }
  if (!SAFE_TYPES.has(issue.type)) {
    return { safe: false, unsafeReason: `Unsupported issue type ${issue.type}.` };
  }
  return classifySonarIssue(issue, workspaceRoot);
}

export function triageIssues({ issues, workspaceRoot, unsafeRules = UNSAFE_RULE_KEYS }) {
  const ranked = rankIssues(issues).map((issue) => ({
    ...issue,
    ...classifyIssue(issue, { workspaceRoot, unsafeRules })
  }));
  return {
    issues: ranked,
    safeIssues: ranked.filter((issue) => issue.safe),
    humanAttention: ranked
      .filter((issue) => !issue.safe)
      .map((issue) => ({ ...issue, reason: issue.unsafeReason }))
  };
}

export async function buildTriageResult(config, options = {}) {
  const { workspaceRoot = config.workspaceRoot, fetchImpl, timeoutMs } = options;
  const fetched = await fetchTriageIssues(config, { fetchImpl, timeoutMs });
  const backlogTasks = loadBacklogTasks(config.backlogFile);
  const triaged = triageIssues({ issues: [...fetched.issues, ...backlogTasks], workspaceRoot });
  return {
    ...fetched,
    fetchedAt: nowIso(),
    ...triaged
  };
}
