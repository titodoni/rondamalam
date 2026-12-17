import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export function createTempWorkspace(t) {
  const root = mkdtempSync(join(tmpdir(), "omega-health-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "src"), { recursive: true });
  mkdirSync(join(root, "samples"), { recursive: true });
  writeFileSync(join(root, "README.md"), "# Sample project\n", "utf8");
  writeFileSync(join(root, ".env.example"), "EXAMPLE_KEY=value\n", "utf8");
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ name: "sample", scripts: { test: "node --test" }, dependencies: {} }, null, 2),
    "utf8"
  );
  writeFileSync(join(root, "src", "app.js"), "// TODO: add health check\nexport const ok = true;\n", "utf8");
  writeFileSync(join(root, "src", "app.test.js"), "// sample test\n", "utf8");
  writeFileSync(
    join(root, "samples", "sample-target.js"),
    "export function sampleTarget(value) {\n  const unusedValue = value;\n  return value;\n}\n",
    "utf8"
  );
  writeFileSync(join(root, "sonar-project.properties"), "sonar.projectKey=titodoni_rondamalam\n", "utf8");
  return {
    root,
    workspaceRoot: root,
    env: {},
    runsDir: join(root, "runs"),
    stateDir: join(root, ".omega-state"),
    scheduleFile: join(root, "schedule.json")
  };
}

export function writeSchedule(filePath, schedule) {
  writeFileSync(filePath, `${JSON.stringify(schedule, null, 2)}\n`, "utf8");
}

export function fakeFixOptions({
  gatePass = true,
  tirionRunner,
  localCheckRunner,
  gateChecker,
  ...rest
} = {}) {
  const defaultTirionRunner = async ({ workspaceRoot, issue }) => {
    const target = resolve(workspaceRoot, issue.file);
    if (existsSync(target)) {
      const content = readFileSync(target, "utf8");
      const updated = content.replace(/  const unusedValue = value;\n/, "");
      writeFileSync(target, updated, "utf8");
    }
    return { ok: true, exitCode: 0, stdout: "fixed", stderr: "", timedOut: false };
  };

  return {
    tirionRunner: tirionRunner ?? defaultTirionRunner,
    localCheckRunner:
      localCheckRunner ??
      (async () => ({ ok: true, exitCode: 0, timedOut: false, stdout: "local checks ok", stderr: "" })),
    gateChecker:
      gateChecker ??
      (async ({ config, localCheckPassed }) => ({
        passed: Boolean(localCheckPassed) && gatePass,
        mode: config.sonarToken ? "live" : "sample",
        status: Boolean(localCheckPassed) && gatePass ? "OK" : "ERROR",
        reason: gatePass ? "simulated gate pass" : "simulated gate failure"
      })),
    ...rest
  };
}
