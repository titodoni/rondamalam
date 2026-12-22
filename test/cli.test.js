import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { findLatestRunId, runOrResumeAudit } from "../src/audit.js";
import { createAuditModel } from "../src/agents.js";
import { loadDotEnv, resolveConfig } from "../src/config.js";
import { main } from "../src/index.js";
import { createTempWorkspace, fakeFixOptions } from "./helpers.js";

test("CLI main handles init, tick, demo, soak, and invalid subcommands", async (t) => {
  const workspace = createTempWorkspace(t);
  const baseFlags = [
    "--workspace-root",
    workspace.root,
    "--runs-dir",
    workspace.runsDir,
    "--state-dir",
    workspace.stateDir,
    "--schedule-file",
    workspace.scheduleFile
  ];
  const opts = { loadEnv: false, env: { TIRION_COMMAND: "/nonexistent-tirion-cli" } };

  const initCode = await main(["init", ...baseFlags, "--now", "2026-09-23T15:00:00Z"], opts);
  assert.equal(initCode, 0);
  assert.ok(existsSync(workspace.scheduleFile));

  const notDueCode = await main(["tick", ...baseFlags, "--now", "2026-09-23T15:05:00Z"], opts);
  assert.equal(notDueCode, 0);

  const demoCode = await main(["demo", ...baseFlags, "--run-id", "cli-demo"], opts);
  assert.equal(demoCode, 0);
  assert.ok(existsSync(join(workspace.runsDir, "cli-demo", "morning-report.md")));
  assert.ok(existsSync(join(workspace.runsDir, "cli-demo", "newspaper.html")));
  assert.ok(existsSync(join(workspace.runsDir, "latest-newspaper.html")));

  const printCode = await main(["print", ...baseFlags, "--lp"], {
    ...opts,
    printOptions: {
      browserCommand: "fake-chrome",
      execRunner: async ({ command, args }) => {
        if (command === "fake-chrome") {
          const pdfArg = args.find((a) => a.startsWith("--print-to-pdf="));
          if (pdfArg) {
            writeFileSync(pdfArg.slice("--print-to-pdf=".length), "%PDF-1.4\n", "utf8");
          }
          return { ok: true, exitCode: 0, stdout: "", stderr: "" };
        }
        return { ok: true, exitCode: 0, stdout: "request id is Office-42", stderr: "" };
      }
    }
  });
  assert.equal(printCode, 0);

  const soakCode = await main(
    ["soak", ...baseFlags, "--max-runs", "1", "--duration-ms", "1000", "--interval-ms", "10", "--run-prefix", "cli-soak"],
    opts
  );
  assert.equal(soakCode, 0);
  assert.ok(existsSync(join(workspace.runsDir, "soak-summary.md")));

  const badCode = await main(["unknown-subcommand", ...baseFlags], opts);
  assert.equal(badCode, 1);
});

test("CLI parses --backlog-file and persists it in saved config", async (t) => {
  const workspace = createTempWorkspace(t);
  const backlogPath = join(workspace.root, "backlog.json");
  writeFileSync(
    backlogPath,
    JSON.stringify([{ key: "CLI-BUILD-1", file: "src/new-cli.js", title: "Build CLI feature", status: "OPEN" }]),
    "utf8"
  );
  const code = await main(
    [
      "demo",
      "--workspace-root",
      workspace.root,
      "--runs-dir",
      workspace.runsDir,
      "--state-dir",
      workspace.stateDir,
      "--schedule-file",
      workspace.scheduleFile,
      "--run-id",
      "cli-backlog",
      "--backlog-file",
      "backlog.json"
    ],
    { loadEnv: false, env: { TIRION_COMMAND: "/nonexistent-tirion-cli" } }
  );
  assert.equal(code, 0);
  const state = JSON.parse(readFileSync(join(workspace.stateDir, "runs", "cli-backlog.json"), "utf8"));
  assert.equal(state.savedConfig.backlogFile, backlogPath);
  const triage = JSON.parse(readFileSync(join(workspace.runsDir, "cli-backlog", "triage.json"), "utf8"));
  assert.ok(triage.issues.some((issue) => issue.key === "CLI-BUILD-1" && issue.type === "BUILD_TASK"));
});

test("findLatestRunId, runOrResumeAudit, and loadDotEnv work cleanly", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);

  assert.throws(() => findLatestRunId(config), /No saved runs found/);

  const first = await runOrResumeAudit({
    config,
    runId: "idempotent-run",
    model: createAuditModel({ env: {} }),
    fixOptions: fakeFixOptions()
  });
  assert.equal(first.status, "succeeded");
  assert.equal(findLatestRunId(config), "idempotent-run");

  const second = await runOrResumeAudit({
    config,
    runId: "idempotent-run",
    model: createAuditModel({ env: {} }),
    fixOptions: fakeFixOptions()
  });
  assert.equal(second.alreadyCompleted, true);
  assert.equal(second.status, "succeeded");

  const envPath = join(workspace.root, ".env.test");
  writeFileSync(envPath, "OMEGA_TEST_DOTENV_LOADED=yes\n", "utf8");
  loadDotEnv(envPath);
  assert.equal(process.env.OMEGA_TEST_DOTENV_LOADED, "yes");
  delete process.env.OMEGA_TEST_DOTENV_LOADED;
});
