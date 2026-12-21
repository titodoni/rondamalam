import { SAMPLE_MODE_NOTICE } from "./sonar.js";
import { nowIso } from "./logging.js";
import { getPressPhotoDataUri } from "./press-photo.js";

function escapeCell(value) {
  return String(value ?? "").replaceAll("|", String.raw`\|`).replaceAll("\r", "").replaceAll("\n", " ");
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function issueLocation(issue) {
  if (!issue.file) {
    return "no local location";
  }
  return issue.line ? `${issue.file}:${issue.line}` : issue.file;
}

function issueHeadline(issue) {
  return `**${issue.key}** — [${issue.severity}/${issue.type}] \`${issue.rule}\` at \`${issueLocation(issue)}\` — ${issue.message}`;
}

export function formatFailingConditions(conditions) {
  if (!Array.isArray(conditions) || conditions.length === 0) {
    return null;
  }
  const failing = conditions.filter((item) => item && item.status && item.status !== "OK");
  if (failing.length === 0) {
    return null;
  }
  return failing
    .map((item) => {
      const metric = item.metricKey ?? "metric";
      const actual = item.actualValue ?? "?";
      const threshold = item.errorThreshold !== undefined ? ` (threshold ${item.errorThreshold})` : "";
      return `${metric}=${actual}${threshold} [${item.status}]`;
    })
    .join(", ");
}

function formatDuration(durationMs) {
  if (!Number.isFinite(durationMs) || durationMs < 0) {
    return null;
  }
  if (durationMs < 1000) {
    return `${Math.round(durationMs)}ms`;
  }
  return `${(durationMs / 1000).toFixed(1)}s`;
}

function normalizeMeta(result, meta = {}) {
  return {
    mode: result.mode ?? meta.mode ?? "unknown",
    source: result.source ?? meta.source ?? "unknown",
    notice: result.notice ?? meta.notice ?? null,
    projectKey: result.projectKey ?? meta.projectKey ?? "unknown",
    hostUrl: result.hostUrl ?? meta.hostUrl ?? "unknown",
    runId: result.runId ?? meta.runId ?? "unknown",
    workspaceRoot: meta.workspaceRoot ?? result.workspaceRoot ?? "unknown",
    modelId: meta.modelId ?? result.modelId ?? null,
    generatedAt: result.generatedAt ?? meta.generatedAt ?? nowIso(),
    agentNote: typeof meta.agentNote === "string" ? meta.agentNote.trim() : "",
    recovery: meta.recovery ?? result.recovery ?? null,
    fixed: result.fixed ?? [],
    rejected: result.rejected ?? [],
    memorySkipped: result.memorySkipped ?? [],
    humanAttention: result.humanAttention ?? [],
    issues: result.issues ?? []
  };
}

function buildModeBanner(ctx) {
  if (ctx.mode === "sample") {
    const rawNotice = ctx.notice ?? SAMPLE_MODE_NOTICE;
    const prefix = "Sample mode:";
    const trimmed = rawNotice.toLowerCase().startsWith(prefix.toLowerCase())
      ? rawNotice.slice(prefix.length).trim()
      : rawNotice;
    return `> **Sample mode:** ${trimmed} Quality gate checks used the sample-mode local gate proxy.`;
  }
  if (ctx.error) {
    return `> **Live mode:** Issues were requested from SonarQube (${ctx.hostUrl}, project ${ctx.projectKey}), but triage failed: ${ctx.error}`;
  }
  return `> **Live mode:** Issues fetched from SonarQube (${ctx.hostUrl}, project ${ctx.projectKey}).`;
}

function appendFixedMarkdown(lines, fixed) {
  if (fixed.length === 0) {
    lines.push("- None.");
    return;
  }
  for (const issue of fixed) {
    const gate = issue.gate ?? {};
    const duration = formatDuration(issue.durationMs);
    const timing = duration ? ` (${duration})` : "";
    lines.push(
      `- ${issueHeadline(issue)}`,
      `  - Gate: **${gate.status ?? "unknown"}** (${gate.mode ?? "unknown"}): ${gate.reason ?? "no gate detail"}${timing}`
    );
    if (issue.diff) {
      lines.push("", "```diff", issue.diff, "```", "");
    }
  }
}

function appendRejectedMarkdown(lines, rejected) {
  if (rejected.length === 0) {
    lines.push("- None.");
    return;
  }
  for (const issue of rejected) {
    lines.push(
      `- ${issueHeadline(issue)}`,
      `  - Reason: ${issue.reason ?? "unknown"}. Change reverted: ${issue.reverted ? "yes" : "no"}.`
    );
    const failingConditions = formatFailingConditions(issue.gate?.conditions);
    if (failingConditions) {
      lines.push(`  - Failing gate conditions: \`${failingConditions}\``);
    }
  }
}

function appendMemorySkippedMarkdown(lines, memorySkipped) {
  if (memorySkipped.length === 0) {
    return;
  }
  lines.push("", "## Skipped via Cross-Shift Memory", "");
  for (const issue of memorySkipped) {
    const hashShort = issue.fileSha256 ? ` (sha256 \`${String(issue.fileSha256).slice(0, 12)}\`)` : "";
    lines.push(
      `- ${issueHeadline(issue)}`,
      `  - Memory recall: unchanged file${hashShort} previously failed in \`${issue.priorRunId ?? "prior-run"}\` (${issue.reason ?? "prior rejection"}).`
    );
  }
}

function appendRankingMarkdown(lines, issues) {
  lines.push("", "## Triage Ranking", "");
  if (issues.length === 0) {
    lines.push("- No issues were returned.");
    return;
  }
  lines.push(
    "| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |"
  );
  for (const issue of issues) {
    lines.push(
      `| ${issue.rank ?? ""} | ${escapeCell(issue.key)} | ${escapeCell(issue.severity)} | ${escapeCell(issue.type)} | ${
        issue.safe ? "yes" : "no"
      } | ${escapeCell(issueLocation(issue))} | ${escapeCell(issue.rule)} | ${escapeCell(issue.message)} |`
    );
  }
}

export function buildMorningReport(result, meta = {}) {
  const ctx = { ...normalizeMeta(result, meta), error: result.error ?? null };
  const summaryParts = [
    `Fixed: ${ctx.fixed.length}`,
    `rejected: ${ctx.rejected.length}`,
    `needs human attention: ${ctx.humanAttention.length}`,
    `ranked issues: ${ctx.issues.length}`
  ];
  if (ctx.memorySkipped.length > 0) {
    summaryParts.push(`skipped via memory: ${ctx.memorySkipped.length}`);
  }

  const lines = [
    "# Morning SonarQube Fix Report",
    "",
    buildModeBanner(ctx),
    "",
    `- **Run:** ${ctx.runId}`,
    `- **Workspace:** ${ctx.workspaceRoot}`,
    `- **Project:** ${ctx.projectKey}`,
    `- **Issue source:** ${ctx.source}`,
    `- **Mode:** ${ctx.mode}`
  ];
  if (ctx.modelId) {
    lines.push(`- **Omega model:** ${ctx.modelId}`);
  }
  if (ctx.recovery) {
    const restoredText =
      ctx.recovery.recoveredIssues?.length > 0
        ? `; restored interrupted snapshot for ${ctx.recovery.recoveredIssues.join(", ")}`
        : "";
    lines.push(
      `- **Crash recovery:** Resumed ${ctx.recovery.resumedCount} time(s)${
        ctx.recovery.lastResumedAt ? ` (latest at ${ctx.recovery.lastResumedAt})` : ""
      } from saved Omega checkpoint without repeating completed steps${restoredText}.`
    );
  }
  lines.push(
    `- **Generated at:** ${ctx.generatedAt}`,
    "",
    "## Summary",
    "",
    `${summaryParts.join("; ")}.`,
    "",
    "## Issues Fixed",
    ""
  );

  appendFixedMarkdown(lines, ctx.fixed);

  lines.push("", "## Issues Rejected and Why", "");
  appendRejectedMarkdown(lines, ctx.rejected);

  appendMemorySkippedMarkdown(lines, ctx.memorySkipped);

  lines.push("", "## Needs Human Attention", "");
  if (ctx.humanAttention.length === 0) {
    lines.push("- None.");
  } else {
    for (const issue of ctx.humanAttention) {
      lines.push(`- ${issueHeadline(issue)} — ${issue.reason ?? issue.unsafeReason ?? "review required"}`);
    }
  }

  appendRankingMarkdown(lines, ctx.issues);

  if (ctx.agentNote && !ctx.agentNote.includes("# Morning SonarQube Fix Report")) {
    lines.push("", "## Agent Handover Note", "", ctx.agentNote);
  }

  return lines.join("\n");
}

function sonarProjectLink(hostUrl, projectKey) {
  if (!hostUrl || hostUrl === "unknown" || !projectKey || projectKey === "unknown") {
    return null;
  }
  if (hostUrl.includes("sonarcloud.io")) {
    return `${hostUrl}/project/overview?id=${encodeURIComponent(projectKey)}`;
  }
  return `${hostUrl}/dashboard?id=${encodeURIComponent(projectKey)}`;
}

function formatPressDateline(isoString) {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return { dateText: String(isoString ?? "Unknown Date"), timeUtc: "00:00 UTC" };
  }
  const dateText = parsed.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC"
  });
  const timeUtc = `${parsed.toISOString().slice(11, 16)} UTC`;
  return { dateText, timeUtc };
}

function buildLeadStory(ctx) {
  const fixWord = ctx.fixed.length === 1 ? "Fix" : "Fixes";
  const revWord = ctx.rejected.length === 1 ? "Patch" : "Patches";
  if (ctx.error) {
    return {
      headline: "Live SonarQube Wire Interrupted; Shift Escalated to Morning Desk",
      deck: `Triage encountered an upstream API failure (${ctx.error}) before automated patching could proceed.`,
      forecast: "Wire Outage"
    };
  }
  if (ctx.fixed.length > 0 && ctx.rejected.length > 0) {
    return {
      headline: `Night Crew Lands ${ctx.fixed.length} Gate-Verified ${fixWord}; ${ctx.rejected.length} Unsafe ${revWord} Pulled Before Print`,
      deck: `Autonomous Omega agents dispatched Tirion across ${ctx.issues.length} ranked findings, keeping only edits cleared by local checks and the SonarQube quality gate.`,
      forecast: "Gate Clear"
    };
  }
  if (ctx.fixed.length > 0) {
    return {
      headline: `Clean Sweep Overnight: ${ctx.fixed.length} SonarQube ${fixWord} Verified Under Passing Quality Gate`,
      deck: `Every safe finding assigned to Tirion passed local verification and quality gate inspection without a single rollback.`,
      forecast: "Gate Clear"
    };
  }
  if (ctx.rejected.length > 0) {
    return {
      headline: `Quality Gate Holds the Line: ${ctx.rejected.length} Candidate ${revWord} Reverted to Clean Snapshot`,
      deck: `Verification guards caught failing checks on every attempted edit and restored the repository untouched.`,
      forecast: "Gate Guarded"
    };
  }
  if (ctx.issues.length === 0) {
    return {
      headline: "Quiet Watch on the Main Branch: Zero Open SonarQube Findings Overnight",
      deck: "The Triage agent polled the project ledger and confirmed a clean bill of health with no actionable defects.",
      forecast: "All Quiet"
    };
  }
  return {
    headline: `Night Watch Defers ${ctx.humanAttention.length + ctx.memorySkipped.length} Flagged Findings to Morning Engineers`,
    deck: "Open findings were either security-gated for human review or skipped via cross-shift Omega memory recall.",
    forecast: "Desk Review"
  };
}

function renderClippingDiffHtml(diffText) {
  if (!diffText) {
    return "";
  }
  const lines = String(diffText)
    .split("\n")
    .map((line) => {
      let cls = "clip-ctx";
      if (line.startsWith("+++") || line.startsWith("---")) {
        cls = "clip-hdr";
      } else if (line.startsWith("@@")) {
        cls = "clip-hunk";
      } else if (line.startsWith("+")) {
        cls = "clip-add";
      } else if (line.startsWith("-")) {
        cls = "clip-del";
      }
      return `<span class="${cls}">${escapeHtml(line)}</span>`;
    })
    .join("");
  return `<figure class="patch-clipping"><figcaption>Teletype Patch Clipping (Unified Diff)</figcaption><pre><code>${lines}</code></pre></figure>`;
}

function renderFixedDispatchesHtml(fixed) {
  if (fixed.length === 0) {
    return `<p class="empty-note">No automated patches went to press during this watch.</p>`;
  }
  return fixed
    .map((issue, idx) => {
      const timing = formatDuration(issue.durationMs);
      return `<article class="story">
  <div class="ink-stamp">Dispatch No. ${idx + 1} — ${escapeHtml(issue.severity)} ${escapeHtml(issue.type)} — Gate ${escapeHtml(
        issue.gate?.status ?? "OK"
      )}</div>
  <h3 class="story-head">${escapeHtml(issue.key)}: ${escapeHtml(issue.message)}</h3>
  <p class="story-byline">Filed at <code>${escapeHtml(issueLocation(issue))}</code> — Rule <code>${escapeHtml(issue.rule)}</code>${
        timing ? ` — Desk time ${escapeHtml(timing)}` : ""
      }</p>
  <p class="story-body">${escapeHtml(issue.gate?.reason ?? "Verified against local checks and SonarQube quality gate.")}</p>
  ${renderClippingDiffHtml(issue.diff)}
</article>`;
    })
    .join("\n");
}

function renderRetractionsHtml(rejected) {
  if (rejected.length === 0) {
    return `<p class="empty-note">No retractions or snapshot rollbacks were required on this watch.</p>`;
  }
  return rejected
    .map((issue) => {
      const failingConds = formatFailingConditions(issue.gate?.conditions);
      return `<article class="brief">
  <div class="brief-stamp">${issue.reverted ? "Pulled &amp; Reverted" : "Rejected"} — ${escapeHtml(issue.key)}</div>
  <h4 class="brief-head"><code>${escapeHtml(issue.rule)}</code> at <code>${escapeHtml(issueLocation(issue))}</code></h4>
  <p class="brief-body">${escapeHtml(issue.message)}</p>
  <p class="brief-reason"><strong>Desk Ruling:</strong> ${escapeHtml(issue.reason ?? "Verification failed.")}</p>
  ${failingConds ? `<p class="brief-conds"><strong>Gate Metrics:</strong> <code>${escapeHtml(failingConds)}</code></p>` : ""}
</article>`;
    })
    .join("\n");
}

function renderMemoryMorgueHtml(memorySkipped) {
  if (memorySkipped.length === 0) {
    return "";
  }
  const items = memorySkipped
    .map(
      (issue) => `<article class="brief">
  <div class="brief-stamp">OMEGA MEMORY SKIP — ${escapeHtml(issue.key)}</div>
  <h4 class="brief-head"><code>${escapeHtml(issue.rule)}</code> at <code>${escapeHtml(issueLocation(issue))}</code></h4>
  <p class="brief-reason">Unchanged file fingerprint (<code>${escapeHtml(
    String(issue.fileSha256 ?? "").slice(0, 12)
  )}</code>) already failed in edition <code>${escapeHtml(issue.priorRunId ?? "prior-run")}</code> (${escapeHtml(
        issue.reason ?? "prior failure"
      )}).</p>
</article>`
    )
    .join("\n");
  return `<section class="sidebar-block">
  <h2 class="section-rubric">From the Morgue (Memory Wire)</h2>
  ${items}
</section>`;
}

function renderHumanBlotterHtml(humanAttention) {
  if (humanAttention.length === 0) {
    return `<p class="empty-note">No security or manual findings held at the morning desk.</p>`;
  }
  return humanAttention
    .map(
      (issue) => `<article class="brief">
  <div class="brief-stamp">Hold for Engineer — ${escapeHtml(issue.severity)} / ${escapeHtml(issue.type)}</div>
  <h4 class="brief-head">${escapeHtml(issue.key)} at <code>${escapeHtml(issueLocation(issue))}</code></h4>
  <p class="brief-body">${escapeHtml(issue.message)}</p>
  <p class="brief-reason"><strong>Held because:</strong> ${escapeHtml(
    issue.reason ?? issue.unsafeReason ?? "Requires human review."
  )}</p>
</article>`
    )
    .join("\n");
}

export function buildMorningNewspaperHtml(result, meta = {}) {
  const ctx = { ...normalizeMeta(result, meta), error: result.error ?? null };
  const projectUrl = sonarProjectLink(ctx.hostUrl, ctx.projectKey);
  const lead = buildLeadStory(ctx);
  const { dateText, timeUtc } = formatPressDateline(ctx.generatedAt);
  const modeEdition = ctx.mode === "live" ? "Live SonarQube Wire" : "Sample Proxy Wire";
  const pressPhotoUri = getPressPhotoDataUri();
  const rows = ctx.issues
    .map(
      (issue) => `<tr>
  <td>${escapeHtml(issue.rank ?? "")}</td>
  <td><code>${escapeHtml(issue.key)}</code></td>
  <td>${escapeHtml(issue.severity)}</td>
  <td>${escapeHtml(issue.type)}</td>
  <td>${issue.safe ? "Auto-Safe" : "Hold"}</td>
  <td><code>${escapeHtml(issueLocation(issue))}</code></td>
  <td><code>${escapeHtml(issue.rule)}</code></td>
  <td>${escapeHtml(issue.message)}</td>
</tr>`
    )
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>The Night Shift Gazette — ${escapeHtml(ctx.runId)}</title>
<style>
  :root {
    --table-bg: #c9c5bc;
    --newsprint: #f3efe6;
    --newsprint-shade: #e7e2d6;
    --ink: #111111;
    --ink-mid: #2b2b2b;
    --ink-soft: #4d4d4d;
    --rule-dark: #111111;
    --rule-hair: #7a766d;
    --white: #ffffff;
    --font-flag: "Old English Text MT", "UnifrakturMaguntia", "Palatino Linotype", Georgia, "Times New Roman", serif;
    --font-serif: Georgia, "Times New Roman", Times, serif;
    --font-sans: "Franklin Gothic Medium", "Arial Narrow", "Helvetica Neue", Arial, sans-serif;
    --font-mono: ui-monospace, "Courier New", Courier, monospace;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0; overflow-x: clip;
    background: var(--table-bg); color: var(--ink);
    font-family: var(--font-serif); line-height: 1.42;
  }
  .press-bar {
    max-width: 1020px; margin: 16px auto 0; padding: 9px 16px;
    background: var(--ink); color: var(--newsprint); font-family: var(--font-sans);
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; font-size: 0.84rem;
  }
  .print-btn {
    appearance: none; border: 1px solid var(--newsprint); background: var(--newsprint); color: var(--ink);
    font-family: var(--font-sans); font-weight: 700; font-size: 0.84rem; padding: 6px 14px; cursor: pointer;
  }
  .print-btn:hover { background: var(--white); }
  .print-btn:focus-visible, a:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }

  .broadsheet {
    max-width: 1020px; margin: 0 auto 36px; background: var(--newsprint);
    padding: 26px 32px 34px; border: 1px solid var(--rule-hair);
    box-shadow: 0 12px 34px rgba(0, 0, 0, 0.28);
  }

  /* Classic Broadsheet Flag / Masthead */
  .flag {
    display: grid; grid-template-columns: 175px minmax(0, 1fr) 175px; gap: 16px; align-items: center;
    border-top: 4px solid var(--rule-dark); padding: 10px 0 12px; position: relative;
  }
  .flag::before {
    content: ""; position: absolute; top: 2px; left: 0; right: 0; border-top: 1px solid var(--rule-dark);
  }
  .ear-box {
    border: 1px solid var(--rule-dark); padding: 7px 9px; font-size: 0.74rem; line-height: 1.32;
    text-align: center; background: var(--newsprint);
  }
  .ear-motto { font-style: italic; font-weight: 700; display: block; border-bottom: 1px solid var(--rule-hair); padding-bottom: 3px; margin-bottom: 4px; }
  .ear-box a { color: var(--ink); text-decoration: underline; }
  .flag-center { text-align: center; min-width: 0; }
  .flag-title {
    margin: 0; font-family: var(--font-flag);
    font-size: clamp(2.1rem, 4.4vw, 3.35rem); line-height: 0.98; font-weight: 900;
    letter-spacing: -0.015em; overflow-wrap: break-word;
  }
  .flag-ornament { margin: 5px 0 2px; font-size: 0.78rem; color: var(--ink-mid); }
  .flag-sub { margin: 0; font-size: 0.8rem; font-style: italic; color: var(--ink-mid); }

  /* Folio / Volume Dateline Strip */
  .folio-bar {
    display: grid; grid-template-columns: 1fr auto 1fr; gap: 12px; align-items: center;
    border-top: 2px solid var(--rule-dark); border-bottom: 3px double var(--rule-dark);
    padding: 5px 4px; font-family: var(--font-sans); font-size: 0.76rem; font-weight: 700;
  }
  .folio-center { text-align: center; }
  .folio-right { text-align: right; }

  /* Screaming Front-Page Banner Headline */
  .banner {
    text-align: center; padding: 14px 8px 12px; border-bottom: 2px solid var(--rule-dark);
  }
  .banner-head {
    margin: 0 0 8px; font-family: var(--font-serif);
    font-size: clamp(1.7rem, 3.2vw, 2.55rem); line-height: 1.04; font-weight: 900;
    letter-spacing: -0.025em; overflow-wrap: break-word;
  }
  .banner-deck {
    margin: 0 auto; max-width: 780px; font-size: 1.02rem; font-style: italic; color: var(--ink-mid);
  }

  /* 4-Column Asymmetric Broadsheet Front Page (1 : 2 : 1) */
  .front-grid {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2.05fr) minmax(0, 1fr);
    gap: 0; border-bottom: 3px double var(--rule-dark); padding: 14px 0;
  }
  .col-lead {
    padding-right: 14px; border-right: 1px solid var(--rule-dark); min-width: 0;
  }
  .col-center {
    padding: 0 16px; border-right: 1px solid var(--rule-dark); min-width: 0;
  }
  .col-right {
    padding-left: 14px; min-width: 0;
  }

  .column-head {
    margin: 0 0 6px; font-size: 1.16rem; line-height: 1.15; font-weight: 800;
    border-bottom: 1px solid var(--rule-dark); padding-bottom: 5px; break-after: avoid;
  }
  .byline-box {
    border-bottom: 1px solid var(--rule-hair); padding-bottom: 5px; margin-bottom: 8px;
    font-size: 0.76rem; line-height: 1.28;
  }
  .byline-author { font-family: var(--font-sans); font-weight: 700; display: block; }
  .byline-credit { font-style: italic; color: var(--ink-soft); }

  .wire-copy {
    margin: 0 0 10px; font-size: 0.89rem; text-align: justify; hyphens: auto;
  }
  .wire-copy.dropcap::first-letter {
    float: left; font-size: 2.85rem; line-height: 0.82; padding-right: 6px; padding-top: 3px; font-weight: 900;
  }

  /* Classic Dotted-Leader Newspaper Box Score */
  .box-score {
    margin-top: 12px; border-top: 2px solid var(--rule-dark); border-bottom: 2px solid var(--rule-dark);
    padding: 7px 0; break-inside: avoid;
  }
  .box-score-title {
    margin: 0 0 6px; font-family: var(--font-sans); font-size: 0.78rem; font-weight: 700;
    text-align: center; border-bottom: 1px solid var(--rule-hair); padding-bottom: 4px;
  }
  .score-row {
    display: flex; justify-content: space-between; align-items: baseline;
    font-size: 0.82rem; padding: 2px 0; border-bottom: 1px dotted var(--rule-hair);
  }
  .score-row:last-child { border-bottom: none; }
  .score-val { font-family: var(--font-mono); font-weight: 700; }

  /* Front-Page B&W Halftone Press Photograph */
  .lead-photo {
    margin: 0 0 14px; padding-bottom: 10px; border-bottom: 2px solid var(--rule-dark); break-inside: avoid;
  }
  .photo-plate {
    border: 1px solid var(--rule-dark); padding: 3px; background: var(--white);
  }
  .photo-plate img {
    display: block; width: 100%; height: auto; aspect-ratio: 16 / 9; object-fit: cover;
    filter: grayscale(100%) contrast(1.08);
  }
  .photo-credit {
    text-align: right; font-family: var(--font-sans); font-size: 0.68rem; color: var(--ink-soft); margin: 3px 0 2px;
  }
  .photo-cutline {
    margin: 0; font-size: 0.8rem; line-height: 1.34; text-align: justify; color: var(--ink-mid);
  }

  .section-rubric {
    margin: 0 0 10px; padding: 3px 6px;
    background: var(--ink); color: var(--newsprint);
    font-family: var(--font-sans); font-size: 0.78rem; font-weight: 700; break-after: avoid;
  }

  /* Dispatches & Teletype Patch Clippings (Strictly B&W) */
  .story { padding-bottom: 12px; margin-bottom: 12px; border-bottom: 1px solid var(--rule-hair); break-inside: avoid; }
  .story:last-child { border-bottom: none; margin-bottom: 0; }
  .ink-stamp {
    display: inline-block; border: 1px solid var(--rule-dark); padding: 1px 6px;
    font-family: var(--font-sans); font-size: 0.7rem; font-weight: 700; margin-bottom: 4px;
  }
  .story-head { margin: 0 0 4px; font-size: 1.02rem; line-height: 1.2; font-weight: 800; overflow-wrap: break-word; }
  .story-byline { margin: 0 0 5px; font-family: var(--font-sans); font-size: 0.74rem; color: var(--ink-soft); }
  .story-body { margin: 0; font-size: 0.86rem; text-align: justify; }

  .patch-clipping {
    margin: 8px 0 2px; border: 1px solid var(--rule-dark); background: var(--newsprint-shade);
    padding: 6px 8px; break-inside: avoid;
  }
  .patch-clipping figcaption {
    font-family: var(--font-sans); font-size: 0.69rem; font-weight: 700;
    border-bottom: 1px solid var(--rule-dark); padding-bottom: 3px; margin-bottom: 5px;
  }
  .patch-clipping pre { margin: 0; overflow-x: auto; font-family: var(--font-mono); font-size: 0.72rem; line-height: 1.32; }
  .patch-clipping span { display: block; white-space: pre-wrap; word-break: break-word; }
  .clip-hdr { font-weight: 700; }
  .clip-hunk { color: var(--ink-soft); }
  .clip-add { border-left: 3px solid var(--ink); padding-left: 5px; font-weight: 700; }
  .clip-del { border-left: 1px dashed var(--ink-soft); padding-left: 7px; text-decoration: line-through; color: var(--ink-soft); }
  .clip-ctx { padding-left: 8px; color: var(--ink-mid); }

  /* Right Column Retractions & Blotter */
  .sidebar-block { margin-bottom: 16px; break-inside: avoid; }
  .brief {
    padding: 0 0 9px; margin-bottom: 9px; border-bottom: 1px solid var(--rule-hair); break-inside: avoid;
  }
  .brief:last-child { border-bottom: none; margin-bottom: 0; }
  .brief-stamp {
    font-family: var(--font-sans); font-size: 0.71rem; font-weight: 700;
    border-bottom: 1px dotted var(--rule-dark); display: inline-block; margin-bottom: 3px;
  }
  .brief-head { margin: 0 0 3px; font-size: 0.88rem; overflow-wrap: break-word; }
  .brief-body, .brief-reason, .brief-conds { margin: 3px 0; font-size: 0.81rem; text-align: justify; }
  .empty-note { margin: 4px 0 10px; font-style: italic; color: var(--ink-soft); font-size: 0.83rem; }

  /* Below-the-Fold Classifieds Wire Ledger */
  .ledger-section { padding-top: 14px; }
  table { width: 100%; border-collapse: collapse; font-family: var(--font-sans); font-size: 0.75rem; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th, td { text-align: left; padding: 5px 6px; border-bottom: 1px solid var(--rule-hair); vertical-align: top; }
  th { border-top: 2px solid var(--rule-dark); border-bottom: 2px solid var(--rule-dark); font-weight: 700; }
  code { font-family: var(--font-mono); font-size: 0.92em; }

  .colophon {
    margin-top: 16px; padding-top: 8px; border-top: 3px double var(--rule-dark);
    display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px;
    font-family: var(--font-sans); font-size: 0.72rem; color: var(--ink-soft);
  }

  @media (max-width: 820px) {
    .flag { grid-template-columns: 1fr; }
    .folio-bar { grid-template-columns: 1fr; text-align: center; }
    .folio-right { text-align: center; }
    .front-grid { grid-template-columns: 1fr; gap: 16px; }
    .col-lead, .col-center { border-right: none; padding: 0 0 14px; border-bottom: 1px solid var(--rule-dark); }
    .col-right { padding-left: 0; }
  }

  @page { size: A4 portrait; margin: 10mm 11mm; }
  @media print {
    html, body { background: #ffffff; color: #000000; font-size: 9.5pt; }
    .no-print { display: none !important; }
    .broadsheet {
      max-width: none; margin: 0; padding: 0; border: none; box-shadow: none; background: #ffffff;
    }
    .ear-box, .patch-clipping, .photo-plate { background: #ffffff; }
    .section-rubric {
      background: #ffffff; color: #000000;
      border-top: 2px solid #000000; border-bottom: 1px solid #000000; padding: 2px 0;
    }
    .flag { grid-template-columns: 145px minmax(0, 1fr) 145px; }
    .folio-bar { grid-template-columns: 1fr auto 1fr; }
    .folio-right { text-align: right; }
    .front-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr); gap: 0; }
    .col-lead { padding-right: 10px; border-right: 1px solid #000000; border-bottom: none; }
    .col-center { padding: 0 12px; border-right: 1px solid #000000; border-bottom: none; }
    .col-right { padding-left: 10px; }
    .ear-box a { text-decoration: none; color: #000000; }
  }
</style>
</head>
<body>
  <div class="press-bar no-print">
    <span><strong>Morning Press Desk</strong> — Black &amp; White Broadsheet Edition (<code>${escapeHtml(ctx.runId)}</code>)</span>
    <button type="button" class="print-btn" onclick="window.print()">Print Morning Newspaper</button>
  </div>

  <main class="broadsheet">
    <header class="flag">
      <div class="ear-box">
        <span class="ear-motto">&ldquo;All the Patches Fit to Ship&rdquo;</span>
        <div><strong>Forecast: ${escapeHtml(lead.forecast)}</strong></div>
        <div>${escapeHtml(modeEdition)}</div>
      </div>
      <div class="flag-center">
        <h1 class="flag-title">The Night Shift Gazette</h1>
        <div class="flag-ornament">— ◆ —</div>
        <p class="flag-sub">Autonomous Overnight SonarQube Triage, Tirion Patching &amp; Quality Gate Broadsheet</p>
      </div>
      <div class="ear-box">
        <span class="ear-motto">Morning Edition</span>
        <div>Project: ${
          projectUrl
            ? `<a href="${escapeHtml(projectUrl)}"><code>${escapeHtml(ctx.projectKey)}</code></a>`
            : `<code>${escapeHtml(ctx.projectKey)}</code>`
        }</div>
        <div>Run: <code>${escapeHtml(ctx.runId)}</code></div>
      </div>
    </header>

    <div class="folio-bar">
      <span>VOL. I — OVERNIGHT WATCH</span>
      <span class="folio-center">${escapeHtml(dateText)} — Press Time ${escapeHtml(timeUtc)}</span>
      <span class="folio-right">PRICE: ZERO DOWNTIME</span>
    </div>

    <section class="banner">
      <h2 class="banner-head">${escapeHtml(lead.headline)}</h2>
      <p class="banner-deck">${escapeHtml(lead.deck)}</p>
    </section>

    <div class="front-grid">
      <section class="col-lead">
        <h3 class="column-head">Overnight Desk Dispatch</h3>
        <div class="byline-box">
          <span class="byline-author">By OMEGA NIGHT CREW</span>
          <span class="byline-credit">Special to The Night Shift Gazette${
            ctx.modelId ? ` (${escapeHtml(ctx.modelId)})` : ""
          }</span>
        </div>
        <p class="wire-copy dropcap">SONARQUBE WIRE — While the engineering floor slept, the three-agent Omega workflow polled <code>${escapeHtml(
          ctx.projectKey
        )}</code> across <code>${escapeHtml(ctx.workspaceRoot)}</code> and ranked ${
          ctx.issues.length
        } open ${ctx.issues.length === 1 ? "finding" : "findings"} by severity before handing safe defects to headless Tirion.</p>
        <p class="wire-copy">Every candidate patch was required to clear both local test checks and a fresh SonarQube quality gate inspection. Passing changes were retained on disk (${
          ctx.fixed.length
        } kept); any edit that broke tests or tripped a gate threshold was automatically rolled back from its pre-edit workspace snapshot (${
          ctx.rejected.length
        } reverted).</p>
        ${
          ctx.recovery
            ? `<p class="wire-copy"><strong>PRESS INTERRUPTION &amp; RESUME —</strong> Mid-shift process halt detected; Omega resumed execution${
                ctx.recovery.lastResumedAt ? ` at <code>${escapeHtml(ctx.recovery.lastResumedAt.slice(11, 19))} UTC</code>` : ""
              } from its saved checkpoint without repeating completed steps${
                ctx.recovery.recoveredIssues?.length > 0
                  ? ` and restored interrupted snapshot(s) for <code>${escapeHtml(ctx.recovery.recoveredIssues.join(", "))}</code>`
                  : ""
              }.</p>`
            : ""
        }
        ${
          ctx.memorySkipped.length > 0
            ? `<p class="wire-copy">Cross-shift Omega memory matched ${ctx.memorySkipped.length} unchanged file ${
                ctx.memorySkipped.length === 1 ? "fingerprint" : "fingerprints"
              } from earlier shifts, sparing redundant Tirion runs.</p>`
            : ""
        }
        ${
          ctx.agentNote && !ctx.agentNote.includes("# Morning SonarQube Fix Report")
            ? `<p class="wire-copy">${escapeHtml(ctx.agentNote)}</p>`
            : ""
        }

        <aside class="box-score" aria-label="Overnight Wire Box Score">
          <h4 class="box-score-title">Overnight Wire Box Score</h4>
          <div class="score-row"><span>Verified &amp; Kept</span><span class="score-val">${ctx.fixed.length}</span></div>
          <div class="score-row"><span>Pulled &amp; Reverted</span><span class="score-val">${ctx.rejected.length}</span></div>
          <div class="score-row"><span>Omega Memory Skips</span><span class="score-val">${ctx.memorySkipped.length}</span></div>
          <div class="score-row"><span>Held for Human Desk</span><span class="score-val">${ctx.humanAttention.length}</span></div>
          <div class="score-row"><span>Total Ranked on Wire</span><span class="score-val">${ctx.issues.length}</span></div>
        </aside>
      </section>

      <section class="col-center">
        <figure class="lead-photo">
          <div class="photo-plate">
            <img src="${pressPhotoUri}" alt="Black-and-white press photograph of an unmanned 3 AM rotary newspaper pressroom and code teletype terminal" />
          </div>
          <div class="photo-credit">Wire Photo — Omega Night Rotary Press</div>
          <figcaption class="photo-cutline"><strong>3:00 A.M. ON THE AUTOMATED WIRE —</strong> Unmanned teletype and rotary press monitors log SonarQube quality-gate verdicts on <code>${escapeHtml(
            ctx.projectKey
          )}</code> (${escapeHtml(timeUtc)}) as headless Tirion workers test candidate patches before morning handover.</figcaption>
        </figure>

        <h2 class="section-rubric">Verified Patches Sent to Press</h2>
        ${renderFixedDispatchesHtml(ctx.fixed)}
      </section>

      <aside class="col-right">
        <section class="sidebar-block">
          <h2 class="section-rubric">Retractions &amp; Rollbacks</h2>
          ${renderRetractionsHtml(ctx.rejected)}
        </section>

        ${renderMemoryMorgueHtml(ctx.memorySkipped)}

        <section class="sidebar-block">
          <h2 class="section-rubric">Morning Engineer Blotter</h2>
          ${renderHumanBlotterHtml(ctx.humanAttention)}
        </section>
      </aside>
    </div>

    <section class="ledger-section">
      <h2 class="section-rubric">Classifieds — Complete SonarQube Triage Ledger</h2>
      ${
        ctx.issues.length === 0
          ? `<p class="empty-note">No open findings were returned on the SonarQube wire for this edition.</p>`
          : `<table>
        <thead><tr><th>#</th><th>Issue</th><th>Severity</th><th>Type</th><th>Routing</th><th>Location</th><th>Rule</th><th>Notice</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`
      }
    </section>

    <footer class="colophon">
      <span>Published by Omega Workflow (Triage → Fixer → Reporter) &amp; Tirion CLI</span>
      <span>B&amp;W Direct Print Edition (A4 / Letter) — Run <code>npm run print</code> or press Ctrl+P</span>
    </footer>
  </main>
  <script>
    if (new URLSearchParams(window.location.search).get("print") === "1") {
      window.addEventListener("load", () => { window.print(); });
    }
  </script>
</body>
</html>\n`;
}

export const buildMorningDashboardHtml = buildMorningNewspaperHtml;

export function buildWebhookDigest(result, meta = {}) {
  const ctx = normalizeMeta(result, meta);
  const headline = `The Night Shift Gazette (${ctx.runId}) — Project ${ctx.projectKey} [${ctx.mode}]`;
  const counts = `Fixed: ${ctx.fixed.length} | Rejected & Reverted: ${ctx.rejected.length} | Memory-Skipped: ${ctx.memorySkipped.length} | Human Review: ${ctx.humanAttention.length}`;
  const bullets = [
    ...ctx.fixed.map((item) => `• KEPT ${item.key} (${item.rule} @ ${issueLocation(item)}) — Gate ${item.gate?.status ?? "OK"}`),
    ...ctx.rejected.map((item) => `• REVERTED ${item.key} (${item.rule}) — ${item.reason ?? "gate failed"}`),
    ...ctx.humanAttention.slice(0, 5).map((item) => `• REVIEW ${item.key} (${item.severity}/${item.type}) — ${item.reason ?? item.unsafeReason ?? "unsafe"}`)
  ];
  const bodyText = [headline, counts, ...bullets].join("\n");
  return {
    text: bodyText,
    content: bodyText,
    summary: {
      runId: ctx.runId,
      projectKey: ctx.projectKey,
      mode: ctx.mode,
      modelId: ctx.modelId,
      generatedAt: ctx.generatedAt,
      fixed: ctx.fixed.length,
      rejected: ctx.rejected.length,
      memorySkipped: ctx.memorySkipped.length,
      humanAttention: ctx.humanAttention.length,
      rankedIssues: ctx.issues.length
    }
  };
}

export async function deliverWebhookDigest(webhookUrl, payload, { fetchImpl = fetch, timeoutMs = 10_000 } = {}) {
  if (!webhookUrl) {
    return { attempted: false, delivered: false, status: null };
  }
  try {
    const response = await fetchImpl(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs)
    });
    return { attempted: true, delivered: Boolean(response.ok), status: response.status ?? null };
  } catch (error) {
    return {
      attempted: true,
      delivered: false,
      status: null,
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

export function buildSoakSummaryMarkdown(summary) {
  const entries = summary.entries ?? [];
  const startMs = Date.parse(summary.startedAt);
  const endMs = Date.parse(summary.finishedAt);
  const elapsedHours =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs
      ? ((endMs - startMs) / 3_600_000).toFixed(2)
      : "0.00";
  const totals = entries.reduce(
    (acc, entry) => ({
      fixed: acc.fixed + (entry.fixed ?? 0),
      rejected: acc.rejected + (entry.rejected ?? 0),
      memorySkipped: acc.memorySkipped + (entry.memorySkipped ?? 0),
      humanAttention: acc.humanAttention + (entry.humanAttention ?? 0)
    }),
    { fixed: 0, rejected: 0, memorySkipped: 0, humanAttention: 0 }
  );

  const lines = [
    "# Overnight Night Shift Soak Summary",
    "",
    `- **Started at:** ${summary.startedAt}`,
    `- **Updated at:** ${summary.finishedAt}`,
    `- **Elapsed hours:** ${elapsedHours}h (target ${(summary.durationMs / 3_600_000).toFixed(1)}h)`,
    `- **Shifts completed:** ${summary.shifts} (${summary.succeeded} succeeded, ${summary.failed} failed)`,
    `- **Cumulative outcomes:** ${totals.fixed} fixed, ${totals.rejected} rejected & reverted, ${totals.memorySkipped} skipped via Omega memory, ${totals.humanAttention} flagged for human review`,
    "",
    "## Shift Timeline",
    "",
    "| Shift | Run ID | Status | Started (UTC) | Finished (UTC) | Fixed | Reverted | Memory Skipped | Human Review |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |"
  ];

  for (const entry of entries) {
    lines.push(
      `| ${entry.shift} | \`${escapeCell(entry.runId)}\` | ${escapeCell(entry.status)} | ${escapeCell(
        entry.startedAt
      )} | ${escapeCell(entry.finishedAt)} | ${entry.fixed ?? 0} | ${entry.rejected ?? 0} | ${
        entry.memorySkipped ?? 0
      } | ${entry.humanAttention ?? 0} |`
    );
  }
  return `${lines.join("\n")}\n`;
}
