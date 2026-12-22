#!/usr/bin/env node
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { auditPaths, findLatestRunId, resumeAudit, runAudit } from "./audit.js";
import { loadDotEnv, resolveConfig } from "./config.js";
import { readJsonFile } from "./logging.js";
import { initSchedule, tickSchedule } from "./schedule.js";
import { printMorningNewspaper } from "./printer.js";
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

function configFromFlags(flags, env) {
  return resolveConfig({
    env,
    workspaceRoot: flags["workspace-root"],
    runsDir: flags["runs-dir"],
    stateDir: flags["state-dir"],
    scheduleFile: flags["schedule-file"],
    backlogFile: flags["backlog-file"],
    sonarProjectKey: flags["project-key"],
    sonarOrganization: flags.organization,
    localCheckCommand: flags["local-check"],
    maxIssuesPerShift: flags["max-issues"]
  });
}

function printRunResult(result) {
  console.log(`run: ${result.runId}`);
  console.log(`status: ${result.status}`);
  if (result.reportPath) {
    console.log(`report: ${result.reportPath}`);
  }
  if (result.newspaperPath) {
    console.log(`newspaper: ${result.newspaperPath}`);
  }
  if (result.eventsFile) {
    console.log(`events: ${result.eventsFile}`);
  }
  if (result.error) {
    console.error(`error: ${result.error}`);
  }
}

function createCliProgressLogger(runId) {
  const tag = () => `[${new Date().toISOString().slice(11, 19)} UTC]`;
  return (event) => {
    const label = runId ?? event.workflowRunId ?? "shift";
    if (event.kind === "workflow.step.started" && event.nodeKind === "agent") {
      console.log(`${tag()} [${label}] step started: ${event.nodeId}`);
    } else if (event.kind === "workflow.checkpointed" && event.checkpoint) {
      const done = (event.checkpoint.completedNodeIds ?? []).join(", ") || "none";
      const next = (event.checkpoint.nextNodeIds ?? []).join(", ") || "done";
      console.log(`${tag()} [${label}] checkpoint saved: completed=[${done}] -> next=[${next}]`);
    } else if (event.kind === "triage.fetched") {
      console.log(`${tag()} [${label}] triage fetched ${event.count} issue(s) [mode=${event.mode}]`);
    } else if (event.kind === "issue.recovered") {
      console.log(`${tag()} [${label}] recovered interrupted snapshot for ${event.issueKey}`);
    } else if (event.kind === "tirion.started") {
      console.log(`${tag()} [${label}] invoking Tirion on ${event.issueKey} (safe to Ctrl+C here for pull-the-plug test)...`);
    } else if (event.kind === "gate.checked") {
      console.log(`${tag()} [${label}] quality gate for ${event.issueKey}: ${event.status} (passed=${event.passed})`);
    } else if (event.kind === "handover.rendered") {
      console.log(`${tag()} [${label}] morning newspaper published: ${event.newspaperPath}`);
    }
  };
}

export async function main(argv = process.argv.slice(2), options = {}) {
  if (options.loadEnv !== false) {
    loadDotEnv(options.envFile);
  }
  const { command, flags, positional } = parseArgs(argv);
  const config = configFromFlags(flags, options.env);

  if (command === "run" || command === "demo" || command === "start") {
    const workspaceRoot = flags["workspace-root"] ? resolve(flags["workspace-root"]) : undefined;
    const onEvent = createCliProgressLogger(flags["run-id"]);
    const result = await runAudit({ config, runId: flags["run-id"], workspaceRoot, onEvent });
    printRunResult(result);
    return result.status === "succeeded" ? 0 : 1;
  }

  if (command === "resume") {
    const runId = positional[0] ?? flags["run-id"] ?? findLatestRunId(config);
    const saved = readJsonFile(auditPaths(config, runId).checkpointFile);
    if (saved?.checkpoint) {
      const done = (saved.checkpoint.completedNodeIds ?? []).join(", ");
      const next = (saved.checkpoint.nextNodeIds ?? []).join(", ");
      console.log(
        `[${new Date().toISOString().slice(11, 19)} UTC] [${runId}] resuming from checkpoint (skipping completed=[${done}] -> continuing at=[${next}])`
      );
    }
    const onEvent = createCliProgressLogger(runId);
    const result = await resumeAudit({ config, runId, onEvent });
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
    if (result.summaryFile) {
      console.log(`summary: ${result.summaryFile}`);
    }
    return result.failed > 0 ? 2 : 0;
  }

  if (command === "init") {
    const result = initSchedule({ config, now: flags.now });
    console.log(`schedule: ${result.created ? "created" : "exists"} ${config.scheduleFile}`);
    console.log(`lastRunAt: ${result.schedule.lastRunAt ?? "null"}`);
    return 0;
  }

  if (command === "print") {
    const runId = positional[0] ?? (typeof flags["run-id"] === "string" ? flags["run-id"] : undefined);
    const pdfPath = typeof flags.pdf === "string" ? resolve(flags.pdf) : undefined;
    const printer = typeof flags.printer === "string" ? flags.printer : undefined;
    const sendToCups = Boolean(flags.lp || printer);
    const result = await printMorningNewspaper({
      config,
      runId,
      pdfPath,
      printer,
      sendToCups,
      ...(options.printOptions ?? {})
    });
    console.log(`newspaper: ${result.htmlPath}`);
    if (result.pdfGenerated) {
      console.log(`pdf: ${result.pdfPath}`);
    } else if (result.pdfError) {
      console.error(`pdf warning: ${result.pdfError}`);
    }
    if (sendToCups) {
      if (result.printed) {
        console.log(`printed: ${result.printer}${result.jobOutput ? ` (${result.jobOutput})` : ""}`);
        return 0;
      }
      console.error(`print error: ${result.printError ?? "printer failed"}`);
      return 2;
    }
    return 0;
  }

  console.error("usage: node src/index.js [run|resume|tick|soak|init|print|demo] [options]");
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
