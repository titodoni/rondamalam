import { spawn } from "node:child_process";

const MAX_OUTPUT_BYTES = 100_000;
const KILL_GRACE_MS = 1_000;

function appendLimited(current, chunk) {
  return `${current}${chunk.toString("utf8")}`.slice(0, MAX_OUTPUT_BYTES);
}

export function runCaptured({ command, args = [], cwd, env = {}, timeoutMs, shell = false }) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      shell,
      stdio: ["ignore", "pipe", "pipe"]
    });

    let timeoutHandle;
    let killHandle;
    const clearTimeouts = () => {
      if (timeoutHandle !== undefined) {
        clearTimeout(timeoutHandle);
        timeoutHandle = undefined;
      }
      if (killHandle !== undefined) {
        clearTimeout(killHandle);
        killHandle = undefined;
      }
    };

    const settle = (result) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeouts();
      resolve({ timedOut, stdout, stderr, ...result });
    };

    child.stdout?.on("data", (chunk) => {
      stdout = appendLimited(stdout, chunk);
    });
    child.stderr?.on("data", (chunk) => {
      stderr = appendLimited(stderr, chunk);
    });

    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timeoutHandle = setTimeout(() => {
        timedOut = true;
        child.kill("SIGTERM");
        killHandle = setTimeout(() => {
          child.kill("SIGKILL");
        }, KILL_GRACE_MS);
      }, timeoutMs);
    }

    child.on("error", (error) => {
      settle({ ok: false, exitCode: null, signal: null, error: error instanceof Error ? error.message : String(error) });
    });

    child.on("close", (code, signal) => {
      const ok = !timedOut && code === 0;
      settle({ ok, exitCode: code, signal });
    });
  });
}

export function runShellCommand({ command, cwd, env = {}, timeoutMs }) {
  return runCaptured({ command, cwd, env, timeoutMs, shell: true });
}

export function runExecutable({ command, args = [], cwd, env = {}, timeoutMs }) {
  return runCaptured({ command, args, cwd, env, timeoutMs, shell: false });
}
