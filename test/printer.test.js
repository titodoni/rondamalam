import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { resolveConfig } from "../src/config.js";
import { printMorningNewspaper, renderNewspaperPdf, sendToPrinter } from "../src/printer.js";
import { createTempWorkspace } from "./helpers.js";

test("printMorningNewspaper renders PDF and spools to named CUPS printer", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);
  mkdirSync(workspace.runsDir, { recursive: true });
  const htmlPath = join(workspace.runsDir, "latest-newspaper.html");
  writeFileSync(htmlPath, "<!doctype html><title>Gazette</title><h1>Morning</h1>\n", "utf8");

  let seenLpArgs;
  const execRunner = async ({ command, args }) => {
    if (command === "fake-chrome") {
      const pdfFlag = args.find((arg) => arg.startsWith("--print-to-pdf="));
      writeFileSync(pdfFlag.slice("--print-to-pdf=".length), "%PDF-1.4\n", "utf8");
      return { ok: true, exitCode: 0, stdout: "", stderr: "" };
    }
    if (command === "lp") {
      seenLpArgs = args;
      return { ok: true, exitCode: 0, stdout: "request id is DeskJet-7", stderr: "" };
    }
    return { ok: false, exitCode: 1, stdout: "", stderr: "unexpected" };
  };

  const pdfOnly = await printMorningNewspaper({
    config,
    browserCommand: "fake-chrome",
    execRunner
  });
  assert.equal(pdfOnly.pdfGenerated, true);
  assert.equal(pdfOnly.printed, false);

  const spooled = await printMorningNewspaper({
    config,
    printer: "DeskJet",
    sendToCups: true,
    browserCommand: "fake-chrome",
    execRunner
  });
  assert.equal(spooled.pdfGenerated, true);
  assert.equal(spooled.printed, true);
  assert.equal(spooled.printer, "DeskJet");
  assert.deepEqual(seenLpArgs.slice(0, 2), ["-d", "DeskJet"]);
});

test("printer helpers handle missing files and failed spoolers cleanly", async (t) => {
  const workspace = createTempWorkspace(t);
  const config = resolveConfig(workspace);

  await assert.rejects(() => printMorningNewspaper({ config, runId: "missing" }), /not found/);
  await assert.rejects(
    () => renderNewspaperPdf({ htmlPath: join(workspace.root, "nope.html"), pdfPath: join(workspace.root, "out.pdf") }),
    /not found/
  );
  await assert.rejects(() => sendToPrinter({ filePath: join(workspace.root, "nope.pdf") }), /not found/);

  const htmlPath = join(workspace.root, "edition.html");
  writeFileSync(htmlPath, "<h1>Gazette</h1>", "utf8");
  const noBrowser = await renderNewspaperPdf({
    htmlPath,
    pdfPath: join(workspace.root, "out.pdf"),
    browserCommand: "missing-browser",
    execRunner: async () => ({ ok: false, exitCode: 127, stdout: "", stderr: "not found" })
  });
  assert.equal(noBrowser.ok, false);

  const lpFailed = await sendToPrinter({
    filePath: htmlPath,
    execRunner: async () => ({ ok: false, exitCode: 1, stdout: "", stderr: "no default destination" })
  });
  assert.equal(lpFailed.ok, false);
  assert.match(lpFailed.error, /no default destination/);
});
