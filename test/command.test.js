import assert from "node:assert/strict";
import test from "node:test";
import { runExecutable, runShellCommand } from "../src/command.js";

test("runExecutable captures stdout, stderr, and non-zero exit codes", async () => {
  const ok = await runExecutable({
    command: process.execPath,
    args: ["-e", "process.stdout.write('hello'); process.stderr.write('warn');"]
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.exitCode, 0);
  assert.equal(ok.timedOut, false);
  assert.equal(ok.stdout, "hello");
  assert.equal(ok.stderr, "warn");

  const fail = await runExecutable({
    command: process.execPath,
    args: ["-e", "process.exit(3)"]
  });
  assert.equal(fail.ok, false);
  assert.equal(fail.exitCode, 3);
});

test("runExecutable handles missing binaries and timeouts cleanly", async () => {
  const missing = await runExecutable({
    command: "/nonexistent-binary-omega-night-shift",
    args: []
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.exitCode, null);
  assert.match(missing.error, /ENOENT/);

  const timedOut = await runExecutable({
    command: process.execPath,
    args: ["-e", "setTimeout(() => {}, 5000)"],
    timeoutMs: 40
  });
  assert.equal(timedOut.ok, false);
  assert.equal(timedOut.timedOut, true);
});

test("runShellCommand passes environment overrides to shell commands", async () => {
  const res = await runShellCommand({
    command: `${JSON.stringify(process.execPath)} -e "process.stdout.write(process.env.CUSTOM_FLAG || '')"`,
    env: { CUSTOM_FLAG: "gate-verified" },
    timeoutMs: 5000
  });
  assert.equal(res.ok, true);
  assert.equal(res.stdout, "gate-verified");
});
