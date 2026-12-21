import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { runExecutable } from "./command.js";
import { ensureDir } from "./logging.js";

const DEFAULT_BROWSER_CANDIDATES = ["google-chrome", "chromium", "chromium-browser"];

export function resolveNewspaperHtmlPath(config, runId) {
  if (runId) {
    return join(config.runsDir, runId, "newspaper.html");
  }
  return join(config.runsDir, "latest-newspaper.html");
}

export async function renderNewspaperPdf({
  htmlPath,
  pdfPath,
  browserCommand,
  execRunner = runExecutable,
  timeoutMs = 30_000
}) {
  const resolvedHtml = resolve(htmlPath);
  if (!existsSync(resolvedHtml)) {
    throw new Error(`Morning newspaper HTML not found: ${resolvedHtml}`);
  }
  const resolvedPdf = resolve(pdfPath);
  ensureDir(join(resolvedPdf, ".."));
  const fileUrl = pathToFileURL(resolvedHtml).toString();
  const candidates = browserCommand ? [browserCommand] : DEFAULT_BROWSER_CANDIDATES;
  const profileDir = mkdtempSync(join(tmpdir(), "night-shift-press-"));

  try {
    let lastError = "No headless Chromium/Chrome binary found";
    for (const binary of candidates) {
      const res = await execRunner({
        command: binary,
        args: [
          "--headless",
          "--disable-gpu",
          "--no-sandbox",
          "--no-pdf-header-footer",
          `--user-data-dir=${profileDir}`,
          `--print-to-pdf=${resolvedPdf}`,
          fileUrl
        ],
        env: { HOME: profileDir },
        timeoutMs
      });
      if (res.ok && existsSync(resolvedPdf)) {
        return { ok: true, pdfPath: resolvedPdf, browser: binary };
      }
      lastError = res.error || res.stderr?.trim() || `${binary} exited with code ${res.exitCode ?? "unknown"}`;
    }
    return { ok: false, pdfPath: resolvedPdf, error: lastError };
  } finally {
    rmSync(profileDir, { recursive: true, force: true });
  }
}

export async function sendToPrinter({
  filePath,
  printer,
  lpCommand = "lp",
  execRunner = runExecutable,
  timeoutMs = 15_000
}) {
  const resolvedFile = resolve(filePath);
  if (!existsSync(resolvedFile)) {
    throw new Error(`Printable file not found: ${resolvedFile}`);
  }
  const args = [];
  if (printer && typeof printer === "string") {
    args.push("-d", printer);
  }
  args.push(resolvedFile);
  const res = await execRunner({ command: lpCommand, args, timeoutMs });
  if (!res.ok) {
    return {
      ok: false,
      printer: printer ?? "default",
      error: res.error || res.stderr?.trim() || `lp exited with code ${res.exitCode ?? "unknown"}`
    };
  }
  return {
    ok: true,
    printer: printer ?? "default",
    jobOutput: (res.stdout || "").trim()
  };
}

export async function printMorningNewspaper({
  config,
  runId,
  pdfPath,
  printer,
  sendToCups = false,
  browserCommand,
  lpCommand = "lp",
  execRunner = runExecutable
}) {
  const htmlPath = resolveNewspaperHtmlPath(config, runId);
  if (!existsSync(htmlPath)) {
    throw new Error(`Morning newspaper edition not found at ${htmlPath}; run a shift first.`);
  }
  const targetPdf =
    pdfPath ??
    (runId
      ? join(config.runsDir, runId, "newspaper.pdf")
      : join(config.runsDir, "latest-newspaper.pdf"));

  const pdfResult = await renderNewspaperPdf({
    htmlPath,
    pdfPath: targetPdf,
    browserCommand,
    execRunner
  });

  if (!sendToCups && !printer) {
    return {
      htmlPath,
      pdfGenerated: pdfResult.ok,
      pdfPath: pdfResult.ok ? pdfResult.pdfPath : null,
      pdfError: pdfResult.ok ? null : pdfResult.error,
      printed: false,
      printer: null
    };
  }

  const fileForSpooler = pdfResult.ok ? pdfResult.pdfPath : htmlPath;
  const spool = await sendToPrinter({
    filePath: fileForSpooler,
    printer: typeof printer === "string" ? printer : undefined,
    lpCommand,
    execRunner
  });

  return {
    htmlPath,
    pdfGenerated: pdfResult.ok,
    pdfPath: pdfResult.ok ? pdfResult.pdfPath : null,
    pdfError: pdfResult.ok ? null : pdfResult.error,
    printed: spool.ok,
    printer: spool.printer,
    jobOutput: spool.jobOutput ?? null,
    printError: spool.ok ? null : spool.error
  };
}
