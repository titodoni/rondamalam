#!/usr/bin/env node
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findLatestRunId, resumeAudit, runAudit } from "./audit.js";
import { loadDotEnv, resolveConfig } from "./config.js";
import { initSchedule, tickSchedule } from "./schedule.js";
import { runSoak } from "./soak.js";

function parseArgs(argv) {
  const [command = "run", ...rest] = argv;
  const flags = {};
  const positional = [];

  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (!token.startsWith("--")) {
      positional.push(token);
      continue;
    }
    const key = token.slice(2);
    const next = rest[index + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = true;
    } else {
      flags[key] = next;
      index += 1;
    }
  }

  return { command, flags, positional };
}

function configFromFlags(flags) {
  return resolveConfig({
    workspaceRoot: flags["workspace-root"],
    runsDir: flags["runs-dir"],
    stateDir: flags["state-dir"],
    scheduleFile: flags["schedule-file"]
  });
}

function printRunResult(result) {
  console.log(`run: ${result.runId}`);
  console.log(`status: ${result.status}`);
  if (result.reportPath) {
    console.log(`report: ${result.reportPath}`);
  }
  if (result.eventsFile) {
    console.log(`events: ${result.eventsFile}`);
  }
  if (result.error) {
    console.error(`error: ${result.error}`);
  }
}

export async function main(argv = process.argv.slice(2)) {
  loadDotEnv();
  const { command, flags, positional } = parseArgs(argv);
  const config = configFromFlags(flags);

  if (command === "run" || command === "demo" || command === "start") {
    const workspaceRoot = flags["workspace-root"] ? resolve(flags["workspace-root"]) : undefined;
    const result = await runAudit({ config, runId: flags["run-id"], workspaceRoot });
    printRunResult(result);
    return result.status === "succeeded" ? 0 : 1;
  }

  if (command === "resume") {
    const runId = positional[0] ?? flags["run-id"] ?? findLatestRunId(config);
    const result = await resumeAudit({ config, runId });
    printRunResult(result);
    return result.status === "succeeded" ? 0 : 1;
  }

  if (command === "tick") {
    const result = await tickSchedule({ config, now: flags.now });
    console.log(`schedule: ${result.dueReason}${result.runId ? ` ${result.runId}` : ""}`);
    console.log(`status: ${result.status}${result.lastRunAt ? `; lastRunAt ${result.lastRunAt}` : ""}`);
    if (result.reportPath) {
      console.log(`report: ${result.reportPath}`);
    }
    if (result.error) {
      console.error(`error: ${result.error}`);
    }
    return result.status === "failed" ? 2 : 0;
  }

  if (command === "soak") {
    const workspaceRoot = flags["workspace-root"] ? resolve(flags["workspace-root"]) : undefined;
    const durationMinutes = flags["duration-minutes"] !== undefined ? Number(flags["duration-minutes"]) : 360;
    const intervalMinutes = flags["interval-minutes"] !== undefined ? Number(flags["interval-minutes"]) : 10;
    const durationMs = flags["duration-ms"] !== undefined ? Number(flags["duration-ms"]) : durationMinutes * 60_000;
    const intervalMs = flags["interval-ms"] !== undefined ? Number(flags["interval-ms"]) : intervalMinutes * 60_000;
    const maxRuns = flags["max-runs"] !== undefined ? Number(flags["max-runs"]) : undefined;
    const result = await runSoak({
      config,
      workspaceRoot,
      durationMs,
      intervalMs,
      maxRuns,
      runPrefix: flags["run-prefix"]
    });
    console.log(`soak: ${result.shifts} shifts (${result.succeeded} succeeded, ${result.failed} failed)`);
    console.log(`log: ${result.soakLogFile}`);
    return result.failed > 0 ? 2 : 0;
  }

  if (command === "init") {
    const result = initSchedule({ config, now: flags.now });
    console.log(`schedule: ${result.created ? "created" : "exists"} ${config.scheduleFile}`);
    console.log(`lastRunAt: ${result.schedule.lastRunAt ?? "null"}`);
    return 0;
  }

  console.error("usage: node src/index.js [run|resume|tick|soak|init|demo] [options]");
  return 1;
}

const entryPath = process.argv[1];
if (entryPath && fileURLToPath(import.meta.url) === resolve(entryPath)) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
