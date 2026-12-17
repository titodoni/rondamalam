import { join } from "node:path";
import { runAudit } from "./audit.js";
import { resolveConfig } from "./config.js";
import { appendJsonLine, ensureDir, nowIso } from "./logging.js";

export const DEFAULT_SOAK_DURATION_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_SOAK_INTERVAL_MS = 10 * 60 * 1000;
const RUN_PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,40}$/;

function stampForRunId(date) {
  return date.toISOString().replace(/[-:.]/g, "");
}

function validatePositive(value, name) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number`);
  }
  return value;
}

export async function runSoak(options = {}) {
  const config = options.config ?? resolveConfig();
  const durationMs = validatePositive(options.durationMs ?? DEFAULT_SOAK_DURATION_MS, "durationMs");
  const intervalMs = validatePositive(options.intervalMs ?? DEFAULT_SOAK_INTERVAL_MS, "intervalMs");
  const maxRuns = options.maxRuns ?? Infinity;
  if (maxRuns !== Infinity && (!Number.isInteger(maxRuns) || maxRuns < 1)) {
    throw new Error("maxRuns must be a positive integer");
  }
  const runPrefix = options.runPrefix ?? "soak";
  if (typeof runPrefix !== "string" || !RUN_PREFIX_PATTERN.test(runPrefix)) {
    throw new Error(`Invalid soak run prefix: ${String(runPrefix)}`);
  }
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const clock = options.clock ?? (() => Date.now());
  const soakLogFile = join(config.runsDir, "soak.jsonl");
  ensureDir(config.runsDir);

  const startedAt = nowIso();
  const startMs = clock();
  const entries = [];
  let shift = 0;
  let stopped = false;
  const stop = () => {
    stopped = true;
  };

  appendJsonLine(soakLogFile, {
    timestamp: startedAt,
    kind: "soak.started",
    durationMs,
    intervalMs,
    maxRuns: maxRuns === Infinity ? null : maxRuns,
    runPrefix
  });

  while (!stopped && shift < maxRuns) {
    if (shift > 0 && clock() - startMs >= durationMs) {
      break;
    }
    shift += 1;
    const runId = `${runPrefix}-${String(shift).padStart(3, "0")}-${stampForRunId(new Date(clock()))}`;
    const shiftStartedAt = nowIso();
    appendJsonLine(soakLogFile, { timestamp: shiftStartedAt, kind: "soak.shift.started", shift, runId });

    let result;
    try {
      result = await runAudit({
        config,
        runId,
        workspaceRoot: options.workspaceRoot,
        model: options.model,
        triageOptions: options.triageOptions,
        fixOptions: options.fixOptions,
        onEvent: options.onEvent
      });
    } catch (error) {
      result = {
        runId,
        status: "failed",
        error: error instanceof Error ? error.message : String(error)
      };
    }

    const entry = {
      shift,
      runId,
      status: result.status,
      reportPath: result.reportPath ?? null,
      eventsFile: result.eventsFile ?? null,
      error: result.error ?? null,
      startedAt: shiftStartedAt,
      finishedAt: nowIso()
    };
    entries.push(entry);
    appendJsonLine(soakLogFile, { timestamp: entry.finishedAt, kind: "soak.shift.finished", ...entry });

    if (stopped || shift >= maxRuns) {
      break;
    }
    const remaining = durationMs - (clock() - startMs);
    if (remaining <= 0) {
      break;
    }
    await sleep(Math.min(intervalMs, remaining));
  }

  const finishedAt = nowIso();
  const succeeded = entries.filter((entry) => entry.status === "succeeded").length;
  const summary = {
    startedAt,
    finishedAt,
    durationMs,
    intervalMs,
    shifts: entries.length,
    succeeded,
    failed: entries.length - succeeded,
    soakLogFile,
    entries,
    stop
  };
  appendJsonLine(soakLogFile, {
    timestamp: finishedAt,
    kind: "soak.finished",
    shifts: summary.shifts,
    succeeded: summary.succeeded,
    failed: summary.failed
  });
  return summary;
}
