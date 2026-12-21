import { existsSync } from "node:fs";
import { join } from "node:path";
import { runOrResumeAudit } from "./audit.js";
import { resolveConfig } from "./config.js";
import { appendJsonLine, atomicWriteJson, nowIso, readJsonFile } from "./logging.js";

export const SCHEDULE_ID = "nightly-sonar-fix";
const DAY_MS = 24 * 60 * 60 * 1000;
const STATUS_SUCCEEDED = "succeeded";
const STATUS_FAILED = "failed";
const STATUS_NOT_DUE = "not_due";
const DUE_NEVER_RUN = "never_run";
const DUE_INTERVAL_ELAPSED = "interval_elapsed";

export function normalizeHour(value) {
  const hourUtc = Number(value);
  if (!Number.isInteger(hourUtc) || hourUtc < 0 || hourUtc > 23) {
    throw new Error(`Schedule hourUtc must be an integer from 0 to 23, got ${value}`);
  }
  return hourUtc;
}

export function defaultSchedule(hourUtc = 2) {
  return { scheduleId: SCHEDULE_ID, cadence: "daily", hourUtc: normalizeHour(hourUtc), lastRunAt: null };
}

export function readSchedule(filePath) {
  const raw = readJsonFile(filePath);
  if (!raw) {
    throw new Error(`Schedule file not found: ${filePath}`);
  }
  if (raw.cadence !== "daily") {
    throw new Error(`Unsupported schedule cadence: ${String(raw.cadence)}`);
  }
  const hourUtc = normalizeHour(raw.hourUtc ?? 2);
  return { ...defaultSchedule(hourUtc), ...raw, hourUtc };
}

export function latestScheduledAtOrBefore(now, hourUtc) {
  const candidate = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), hourUtc, 0, 0, 0);
  return new Date(candidate <= now.getTime() ? candidate : candidate - DAY_MS);
}

export function nextScheduledAfter(lastRunAt, hourUtc) {
  const base = lastRunAt instanceof Date ? lastRunAt : new Date(lastRunAt);
  if (Number.isNaN(base.getTime())) {
    throw new Error(`Invalid lastRunAt: ${String(lastRunAt)}`);
  }
  const candidate = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate(), hourUtc, 0, 0, 0);
  return new Date(candidate > base.getTime() ? candidate : candidate + DAY_MS);
}

export function evaluateSchedule(schedule, now = new Date()) {
  const hourUtc = normalizeHour(schedule.hourUtc ?? 2);
  if (!schedule.lastRunAt) {
    return {
      due: true,
      dueReason: DUE_NEVER_RUN,
      scheduledFor: now,
      nextDueAt: nextScheduledAfter(now, hourUtc)
    };
  }

  const lastRunAt = new Date(schedule.lastRunAt);
  if (Number.isNaN(lastRunAt.getTime())) {
    throw new Error(`Invalid schedule lastRunAt: ${schedule.lastRunAt}`);
  }
  const nextDueAt = nextScheduledAfter(lastRunAt, hourUtc);
  if (now.getTime() >= nextDueAt.getTime()) {
    return {
      due: true,
      dueReason: DUE_INTERVAL_ELAPSED,
      scheduledFor: nextDueAt,
      nextDueAt: nextScheduledAfter(nextDueAt, hourUtc)
    };
  }
  return { due: false, dueReason: STATUS_NOT_DUE, scheduledFor: nextDueAt, nextDueAt };
}

export function compactTimestamp(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function initSchedule({ config = resolveConfig(), now = new Date() } = {}) {
  const resolvedNow = now instanceof Date ? now : new Date(now ?? Date.now());
  if (Number.isNaN(resolvedNow.getTime())) {
    throw new Error(`Invalid schedule time: ${String(now)}`);
  }
  if (existsSync(config.scheduleFile)) {
    return { created: false, schedule: readSchedule(config.scheduleFile) };
  }
  const schedule = {
    ...defaultSchedule(config.scheduleHourUtc),
    lastRunAt: latestScheduledAtOrBefore(resolvedNow, config.scheduleHourUtc).toISOString()
  };
  atomicWriteJson(config.scheduleFile, schedule);
  return { created: true, schedule };
}

function logScheduleEvent(config, record) {
  appendJsonLine(join(config.runsDir, "schedule.jsonl"), {
    timestamp: nowIso(),
    scheduleId: SCHEDULE_ID,
    ...record
  });
}

export async function tickSchedule(options = {}) {
  const config = options.config ?? resolveConfig();
  const now = options.now instanceof Date ? options.now : new Date(options.now ?? Date.now());
  if (Number.isNaN(now.getTime())) {
    throw new Error(`Invalid schedule time: ${String(options.now)}`);
  }
  const schedule = readSchedule(config.scheduleFile);
  const evaluation = evaluateSchedule(schedule, now);

  if (!evaluation.due) {
    logScheduleEvent(config, {
      event: "schedule",
      now: nowIso(now),
      dueReason: evaluation.dueReason,
      due: false,
      nextDueAt: evaluation.nextDueAt.toISOString()
    });
    return {
      status: STATUS_NOT_DUE,
      dueReason: evaluation.dueReason,
      nextDueAt: evaluation.nextDueAt.toISOString(),
      schedule
    };
  }

  const scheduledFor = evaluation.scheduledFor;
  const runId = `nightly-${compactTimestamp(scheduledFor)}`;
  logScheduleEvent(config, {
    event: "schedule",
    now: nowIso(now),
    dueReason: evaluation.dueReason,
    due: true,
    scheduledFor: scheduledFor.toISOString(),
    runId
  });

  const result = await runOrResumeAudit({
    config,
    runId,
    model: options.model,
    onEvent: options.onEvent,
    triageOptions: options.triageOptions,
    fixOptions: options.fixOptions
  });

  if (result.status === STATUS_SUCCEEDED) {
    const updated = {
      ...schedule,
      lastRunAt: scheduledFor.toISOString(),
      lastSuccessRunId: runId,
      updatedAt: nowIso(now)
    };
    atomicWriteJson(config.scheduleFile, updated);
    logScheduleEvent(config, {
      event: "completed",
      now: nowIso(now),
      runId,
      status: STATUS_SUCCEEDED,
      lastRunAt: updated.lastRunAt
    });
    return {
      status: STATUS_SUCCEEDED,
      runId,
      dueReason: evaluation.dueReason,
      scheduledFor: scheduledFor.toISOString(),
      lastRunAt: updated.lastRunAt,
      reportPath: result.reportPath,
      schedule: updated
    };
  }

  logScheduleEvent(config, {
    event: STATUS_FAILED,
    now: nowIso(now),
    runId,
    status: result.status,
    error: result.error
  });
  return {
    status: result.status,
    runId,
    dueReason: evaluation.dueReason,
    scheduledFor: scheduledFor.toISOString(),
    error: result.error,
    lastRunAt: schedule.lastRunAt ?? null,
    schedule
  };
}
