import { SAMPLE_MODE_NOTICE } from "./sonar.js";
import { nowIso } from "./logging.js";
import { getPressPhotoDataUri } from "./press-photo.js";
import { runExecutable } from "./command.js";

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
    editorial: meta.editorial ?? result.editorial ?? null,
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

function repoDisplayName(projectKey) {
  if (!projectKey || projectKey === "unknown") {
    return "the repository";
  }
  const raw = String(projectKey).includes("_")
    ? String(projectKey).split("_").slice(1).join("_")
    : String(projectKey);
  if (!raw) {
    return String(projectKey);
  }
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function summarizeDiffStats(diffText) {
  if (!diffText) {
    return null;
  }
  let added = 0;
  let removed = 0;
  let extraLines = 0;
  for (const line of String(diffText).split("\n")) {
    const extraMatch = /^\.\.\. \((\d+) more diff lines\)/.exec(line.trim());
    if (extraMatch) {
      extraLines += Number(extraMatch[1]);
      continue;
    }
    if (line.startsWith("+++") || line.startsWith("---")) {
      continue;
    }
    if (line.startsWith("+")) {
      added += 1;
    } else if (line.startsWith("-")) {
      removed += 1;
    }
  }
  return { added: added + extraLines, removed };
}

function humanizeMetric(metricKey) {
  const map = {
    new_coverage: "new-code test coverage",
    new_duplicated_lines_density: "duplicated lines on new code",
    new_reliability_rating: "new reliability rating",
    new_security_rating: "new security rating",
    new_maintainability_rating: "new maintainability rating",
    new_security_hotspots_reviewed: "security hotspots reviewed"
  };
  return map[metricKey] ?? metricKey;
}

function areaFromFile(filePath) {
  if (!filePath) return "Core";
  const lower = String(filePath).toLowerCase();
  if (lower.includes("chat")) return "Chat";
  if (lower.includes("friend") || lower.includes("buddy")) return "Friends";
  if (lower.includes("presence") || lower.includes("realtime")) return "Realtime Presence";
  if (lower.includes("nudge")) return "Nudges";
  if (lower.includes("crypto") || lower.includes("safety")) return "Encryption & Safety";
  if (lower.includes("validation") || lower.includes("profile")) return "Profiles & Validation";
  if (lower.includes("titlebar") || lower.includes("dialog")) return "Window UI";
  if (lower.includes("supabase")) return "Backend / Supabase";
  return "Codebase";
}

function buildNaturalStoryForChange(issue) {
  if (issue.storyTitle && issue.storySummary) {
    return { title: issue.storyTitle, bodyHtml: escapeHtml(issue.storySummary) };
  }
  const file = issue.file ?? "the codebase";
  const fileHtml = `<code>${escapeHtml(file)}</code>`;
  const msg = String(issue.message ?? "");
  const diff = String(issue.diff ?? "");
  const stats = summarizeDiffStats(diff);
  const addedCount = stats?.added ?? 0;

  if (issue.type === "BUILD_TASK") {
    const cleanSubject = msg.replace(/^Build unit test suite for\s+/i, "").trim();
    const title = cleanSubject
      ? `Added unit tests for ${cleanSubject}`
      : `Completed build task in ${file}`;
    const lineNote = addedCount > 0 ? `Wrote ${addedCount} lines of automated tests in ${fileHtml}. ` : `Added ${fileHtml}. `;
    return {
      title,
      bodyHtml: `${lineNote}All tests, typechecks, the Next.js build, and the SonarQube quality gate passed.`
    };
  }

  if (/localeCompare/i.test(msg) || /localeCompare/i.test(diff)) {
    const extractedHelper = /\+export function ([A-Za-z0-9_]+)/.exec(diff)?.[1];
    const extra = extractedHelper
      ? ` Also extracted a reusable <code>${escapeHtml(extractedHelper)}()</code> helper.`
      : "";
    return {
      title: `Fixed unreliable sorting in ${areaFromFile(file)}`,
      bodyHtml: `Replaced JavaScript's default <code>.sort()</code> with an explicit <code>localeCompare</code> comparator in ${fileHtml} so IDs and lists always sort the same way regardless of input order.${extra}`
    };
  }

  if (/autoFocus/i.test(msg) || /-\s*autoFocus|autoFocus/i.test(diff)) {
    const isButton = /<button/i.test(diff);
    const isInput = /<input/i.test(diff);
    const elem = isButton ? "the Close button" : isInput ? "a text input" : "an interactive element";
    return {
      title: `Stopped ${elem} from hijacking keyboard focus`,
      bodyHtml: `Removed the <code>autoFocus</code> attribute from ${elem} in ${fileHtml} so opening the panel doesn't unexpectedly steal focus from keyboard and screen-reader users.`
    };
  }

  if (/Promises must be awaited/i.test(msg) || /\.catch\(/i.test(diff)) {
    const noteMatch = /setNote\("([^"]+)"\)/.exec(diff);
    if (noteMatch) {
      return {
        title: `Added user-facing error handling when loading older messages fails`,
        bodyHtml: `An async call in ${fileHtml} previously had no <code>.catch()</code> handler, so network failures went unnoticed. Added error handling so users now see <em>&ldquo;${escapeHtml(
          noteMatch[1]
        )}&rdquo;</em> instead of a silent failure.`
      };
    }
    return {
      title: `Handled an unhandled async promise in ${areaFromFile(file)}`,
      bodyHtml: `Added proper async error handling in ${fileHtml} so rejected promises don't fail silently at runtime.`
    };
  }

  if (/non-native interactive/i.test(msg) || /role="presentation"/i.test(diff)) {
    const addedPresentation = /role="presentation"/i.test(diff);
    return {
      title: addedPresentation
        ? `Fixed accessibility role on the draggable window title bar`
        : `Improved accessibility markup in ${areaFromFile(file)}`,
      bodyHtml: addedPresentation
        ? `Added <code>role="presentation"</code> to the draggable title bar container in ${fileHtml} so screen readers don't misread the mouse-drag handle as a broken button.`
        : `Updated interactive element markup in ${fileHtml} (${escapeHtml(msg)}).`
    };
  }

  const diffNote = stats ? ` (+${stats.added} / -${stats.removed} lines)` : "";
  return {
    title: msg || `Updated ${file}`,
    bodyHtml: `Updated ${fileHtml}${diffNote} to resolve: ${escapeHtml(msg)}. Passed local verification and the live SonarQube quality gate.`
  };
}

function describeRejectionInPlainEnglish(issue) {
  const file = issue.file ? `<code>${escapeHtml(issue.file)}</code>` : "the file";
  const failing = Array.isArray(issue.gate?.conditions)
    ? issue.gate.conditions.filter((c) => c && c.status && c.status !== "OK")
    : [];
  let cause = escapeHtml(issue.reason ?? "Verification failed.");
  if (failing.length > 0) {
    const readable = failing
      .map((c) => `${humanizeMetric(c.metricKey)} was ${c.actualValue ?? "?"}% (needed ${c.errorThreshold ?? "80"}%)`)
      .join("; ");
    cause = `The attempted fix didn't pass SonarQube because ${escapeHtml(readable)}.`;
  } else if (String(issue.reason ?? "").toLowerCase().includes("fetch failed")) {
    cause = "SonarCloud was temporarily unreachable, so no edit was kept.";
  }
  const revertNote = issue.reverted ? ` ${file} was automatically rolled back and left untouched.` : "";
  return `${cause}${revertNote}`;
}

function buildLeadStory(ctx) {
  if (ctx.editorial?.headline && ctx.editorial?.deck) {
    return {
      headline: ctx.editorial.headline,
      deck: ctx.editorial.deck,
      forecast: ctx.editorial.forecast ?? (ctx.fixed.length > 0 ? "Gate Clear" : "All Quiet")
    };
  }
  const appName = repoDisplayName(ctx.projectKey);
  const changeWord = ctx.fixed.length === 1 ? "Change" : "Changes";
  const revertWord = ctx.rejected.length === 1 ? "Attempt" : "Attempts";
  const firstFile = ctx.fixed[0]?.file ? ` starting with ${ctx.fixed[0].file}` : "";

  if (ctx.error) {
    return {
      headline: `${appName} Left Untouched Overnight After SonarQube Connection Error`,
      deck: `Could not fetch open issues for ${appName} (${ctx.error}), so no files were modified.`,
      forecast: "Wire Outage"
    };
  }
  if (ctx.fixed.length > 0 && ctx.rejected.length > 0) {
    return {
      headline: `${appName} Morning Update: ${ctx.fixed.length} ${changeWord} Landed, ${ctx.rejected.length} ${revertWord} Safely Rolled Back`,
      deck: `Verified improvements were kept in ${appName} after passing tests and SonarQube; edits that missed quality thresholds were undone cleanly.`,
      forecast: "Gate Clear"
    };
  }
  if (ctx.fixed.length > 0) {
    return {
      headline: `${appName} Morning Update: ${ctx.fixed.length} Verified ${changeWord} Ready for Review`,
      deck: `Overnight work landed cleanly in ${appName}${firstFile}, clearing local tests, build checks, and the live SonarQube quality gate.`,
      forecast: "Gate Clear"
    };
  }
  if (ctx.rejected.length > 0) {
    return {
      headline: `${appName} Held Clean Overnight: ${ctx.rejected.length} Unverified ${revertWord} Reverted`,
      deck: `Every attempted edit failed checks or the SonarQube quality gate, so ${appName} was restored untouched.`,
      forecast: "Gate Guarded"
    };
  }
  if (ctx.issues.length === 0) {
    return {
      headline: `Quiet Watch on the Main Branch: ${appName} Has Zero Open Findings`,
      deck: `Nothing needed fixing in ${appName} overnight — the repository is clean.`,
      forecast: "All Quiet"
    };
  }
  return {
    headline: `${appName} Unchanged Overnight: ${ctx.humanAttention.length + ctx.memorySkipped.length} Items Deferred`,
    deck: `Remaining findings in ${appName} either require human review or were already checked on unchanged files.`,
    forecast: "Desk Review"
  };
}

function renderClippingDiffHtml(diffText) {
  if (!diffText) {
    return "";
  }
  const stats = summarizeDiffStats(diffText);
  const statsLabel = stats ? ` (+${stats.added} / -${stats.removed} lines)` : "";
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
  return `<details class="patch-clipping"><summary>Inspect code diff${escapeHtml(statsLabel)}</summary><pre><code>${lines}</code></pre></details>`;
}

function renderFixedDispatchesHtml(fixed, editorial = null) {
  if (fixed.length === 0) {
    return `<p class="empty-note">No files were modified during this shift.</p>`;
  }
  return fixed
    .map((issue) => {
      const timing = formatDuration(issue.durationMs);
      const edStory = editorial?.stories?.[issue.key] ?? null;
      const area = edStory?.area || areaFromFile(issue.file);
      const story = edStory?.headline && edStory?.summary
        ? { title: edStory.headline, bodyHtml: escapeHtml(edStory.summary) }
        : buildNaturalStoryForChange(issue);
      const shiftTag = issue.shiftNumber ? `Shift ${issue.shiftNumber} · ` : "";
      return `<article class="story">
  <div class="ink-stamp">${escapeHtml(shiftTag)}${escapeHtml(area)} · Verified &amp; Kept</div>
  <h3 class="story-head">${escapeHtml(story.title)}</h3>
  <p class="story-byline"><code>${escapeHtml(issueLocation(issue))}</code>${
        timing ? ` · ${escapeHtml(timing)}` : ""
      }</p>
  <p class="story-body">${story.bodyHtml}</p>
  ${renderClippingDiffHtml(issue.diff)}
</article>`;
    })
    .join("\n");
}

function renderRetractionsHtml(rejected, editorial = null) {
  if (rejected.length === 0) {
    return `<p class="empty-note">Nothing had to be rolled back — every change attempted in this edition passed.</p>`;
  }
  return rejected
    .map((issue) => {
      const failingConds = formatFailingConditions(issue.gate?.conditions);
      const edRoll = editorial?.rollbacks?.[issue.key] ?? null;
      const shiftTag = issue.shiftNumber ? `Shift ${issue.shiftNumber} · ` : "";
      return `<article class="brief">
  <div class="brief-stamp">${escapeHtml(shiftTag)}${issue.reverted ? "Left Untouched (Rolled Back)" : "Rejected"}</div>
  <h4 class="brief-head">${edRoll?.headline ? escapeHtml(edRoll.headline) : `<code>${escapeHtml(issueLocation(issue))}</code>`}</h4>
  <p class="brief-body">${
    edRoll?.summary ? escapeHtml(edRoll.summary) : describeRejectionInPlainEnglish(issue)
  }</p>
  ${edRoll?.headline ? `<p class="brief-conds">File: <code>${escapeHtml(issueLocation(issue))}</code></p>` : ""}
  ${failingConds ? `<p class="brief-conds"><strong>Gate detail:</strong> <code>${escapeHtml(failingConds)}</code></p>` : ""}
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
  <h4 class="brief-head"><code>${escapeHtml(issueLocation(issue))}</code></h4>
  <p class="brief-reason">Skipped because this file hasn&apos;t changed since shift <code>${escapeHtml(
    issue.priorRunId ?? "prior-run"
  )}</code> (${escapeHtml(issue.reason ?? "already processed")}).</p>
</article>`
    )
    .join("\n");
  return `<section class="sidebar-block">
  <h2 class="section-rubric">Skipped (Already Handled Earlier)</h2>
  ${items}
</section>`;
}

function renderHumanBlotterHtml(humanAttention) {
  if (humanAttention.length === 0) {
    return `<p class="empty-note">No security issues or manual blockers are waiting on you this morning.</p>`;
  }
  return humanAttention
    .map(
      (issue) => `<article class="brief">
  <div class="brief-stamp">Needs Your Review — ${escapeHtml(issue.severity)} ${escapeHtml(issue.type)}</div>
  <h4 class="brief-head"><code>${escapeHtml(issueLocation(issue))}</code></h4>
  <p class="brief-body">${escapeHtml(issue.message)}</p>
  <p class="brief-reason"><strong>Why it was held:</strong> ${escapeHtml(
    issue.reason ?? issue.unsafeReason ?? "Requires human review."
  )}</p>
</article>`
    )
    .join("\n");
}

export function buildMorningNewspaperHtml(result, meta = {}) {
  const ctx = { ...normalizeMeta(result, meta), error: result.error ?? null };
  const appName = repoDisplayName(ctx.projectKey);
  const projectUrl = sonarProjectLink(ctx.hostUrl, ctx.projectKey);
  const lead = buildLeadStory(ctx);
  const { dateText, timeUtc } = formatPressDateline(ctx.generatedAt);
  const modeEdition = ctx.mode === "live" ? "Live SonarQube" : "Sample Mode";
  const pressPhotoUri = getPressPhotoDataUri();
  const editionScope = typeof meta.editionScope === "string" && meta.editionScope.trim() ? meta.editionScope.trim() : null;
  const fixedTests = ctx.fixed.filter((i) => i.type === "BUILD_TASK").length;
  const fixedBugs = ctx.fixed.filter((i) => i.type === "BUG").length;
  const fixedCleanups = ctx.fixed.length - fixedTests - fixedBugs;
  const breakdownParts = [];
  if (fixedTests > 0) breakdownParts.push(`${fixedTests} new test ${fixedTests === 1 ? "suite" : "suites"}`);
  if (fixedBugs > 0) breakdownParts.push(`${fixedBugs} bug ${fixedBugs === 1 ? "fix" : "fixes"}`);
  if (fixedCleanups > 0) breakdownParts.push(`${fixedCleanups} code/accessibility ${fixedCleanups === 1 ? "cleanup" : "cleanups"}`);
  const breakdownText = breakdownParts.length > 0 ? ` (${breakdownParts.join(", ")})` : "";
  const touchedFiles = [...new Set(ctx.fixed.map((i) => i.file).filter(Boolean))];
  const touchedFilesPreview =
    touchedFiles.length > 0
      ? touchedFiles
          .slice(0, 4)
          .map((f) => `<code>${escapeHtml(f)}</code>`)
          .join(", ") + (touchedFiles.length > 4 ? `, and ${touchedFiles.length - 4} more` : "")
      : "";
  const morningActionText =
    ctx.humanAttention.length > 0
      ? `There ${ctx.humanAttention.length === 1 ? "is" : "are"} ${ctx.humanAttention.length} flagged ${
          ctx.humanAttention.length === 1 ? "item" : "items"
        } waiting for your review in the right column before merging.`
      : ctx.fixed.length > 0
        ? `No urgent blockers are waiting on you. All ${ctx.fixed.length} kept ${
            ctx.fixed.length === 1 ? "change is" : "changes are"
          } already verified by tests, build, and SonarQube — review the diffs below when you're ready to commit.`
        : `Nothing was modified in ${escapeHtml(appName)}, so your working tree is clean.`;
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
  .patch-clipping summary {
    font-family: var(--font-sans); font-size: 0.72rem; font-weight: 700;
    cursor: pointer; list-style: disclosure-closed; user-select: none;
  }
  .patch-clipping[open] summary {
    border-bottom: 1px solid var(--rule-dark); padding-bottom: 4px; margin-bottom: 6px;
    list-style: disclosure-open;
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
        <p class="flag-sub">Morning Codebase Briefing for ${escapeHtml(appName)} — What Changed While You Slept</p>
      </div>
      <div class="ear-box">
        <span class="ear-motto">Morning Edition</span>
        <div>Repo: ${
          projectUrl
            ? `<a href="${escapeHtml(projectUrl)}"><code>${escapeHtml(ctx.projectKey)}</code></a>`
            : `<code>${escapeHtml(ctx.projectKey)}</code>`
        }</div>
        <div>${editionScope ? escapeHtml(editionScope) : `Run: <code>${escapeHtml(ctx.runId)}</code>`}</div>
      </div>
    </header>

    <div class="folio-bar">
      <span>${escapeHtml(appName.toUpperCase())} MORNING BRIEFING</span>
      <span class="folio-center">${escapeHtml(dateText)} — ${escapeHtml(timeUtc)}</span>
      <span class="folio-right">${ctx.fixed.length} KEPT · ${ctx.rejected.length} REVERTED</span>
    </div>

    <section class="banner">
      <h2 class="banner-head">${escapeHtml(lead.headline)}</h2>
      <p class="banner-deck">${escapeHtml(lead.deck)}</p>
    </section>

    <div class="front-grid">
      <section class="col-lead">
        <h3 class="column-head">What Happened to ${escapeHtml(appName)} Overnight</h3>
        <div class="byline-box">
          <span class="byline-author">${escapeHtml(ctx.editorial?.byline || "Written by Tirion Morning Editor")}</span>
          <span class="byline-credit">${editionScope ? escapeHtml(editionScope) : `Edition ${escapeHtml(ctx.runId)}`}</span>
        </div>
        ${
          Array.isArray(ctx.editorial?.leadParagraphs) && ctx.editorial.leadParagraphs.length > 0
            ? ctx.editorial.leadParagraphs
                .map(
                  (para, idx) =>
                    `<p class="wire-copy${idx === 0 ? " dropcap" : ""}">${escapeHtml(para)}</p>`
                )
                .join("\n        ")
            : ctx.fixed.length > 0
              ? `<p class="wire-copy dropcap">While you were away, ${ctx.fixed.length} verified ${
                  ctx.fixed.length === 1 ? "change landed" : "changes landed"
                } in <strong>${escapeHtml(appName)}</strong>${escapeHtml(breakdownText)}. Updated files include ${touchedFilesPreview}. Every kept change passed local tests, the build, and a live SonarQube quality gate check.</p>`
              : `<p class="wire-copy dropcap">While you were away, <strong>${escapeHtml(
                  appName
                )}</strong> was scanned for open bugs and backlog tasks, and no files were changed on disk.</p>`
        }
        ${
          !(Array.isArray(ctx.editorial?.leadParagraphs) && ctx.editorial.leadParagraphs.length > 0) && ctx.rejected.length > 0
            ? `<p class="wire-copy"><strong>What stayed untouched:</strong> ${ctx.rejected.length} other ${
                ctx.rejected.length === 1 ? "attempt" : "attempts"
              } did not clear verification or SonarQube quality checks, so ${
                ctx.rejected.length === 1 ? "that file was" : "those files were"
              } automatically restored to their exact original state.</p>`
            : ""
        }
        ${
          ctx.recovery
            ? `<p class="wire-copy"><strong>Crash recovery:</strong> The shift was interrupted mid-run and resumed${
                ctx.recovery.lastResumedAt ? ` at <code>${escapeHtml(ctx.recovery.lastResumedAt.slice(11, 19))} UTC</code>` : ""
              } from its last checkpoint without repeating triage${
                ctx.recovery.recoveredIssues?.length > 0
                  ? `, restoring the interrupted snapshot for <code>${escapeHtml(ctx.recovery.recoveredIssues.join(", "))}</code>`
                  : ""
              }.</p>`
            : ""
        }
        ${
          ctx.editorial?.morningAction
            ? `<p class="wire-copy"><strong>What to do this morning:</strong> ${escapeHtml(ctx.editorial.morningAction)}</p>`
            : `<p class="wire-copy"><strong>What to do this morning:</strong> ${morningActionText}</p>`
        }
        ${
          ctx.agentNote && !ctx.agentNote.includes("# Morning SonarQube Fix Report")
            ? `<p class="wire-copy">${escapeHtml(ctx.agentNote)}</p>`
            : ""
        }

        <aside class="box-score" aria-label="${escapeHtml(appName)} Overnight Scoreboard">
          <h4 class="box-score-title">${escapeHtml(appName)} Overnight Summary</h4>
          <div class="score-row"><span>Changes Kept in ${escapeHtml(appName)}</span><span class="score-val">${ctx.fixed.length}</span></div>
          <div class="score-row"><span>Rolled Back (Untouched)</span><span class="score-val">${ctx.rejected.length}</span></div>
          <div class="score-row"><span>Skipped (Already Checked)</span><span class="score-val">${ctx.memorySkipped.length}</span></div>
          <div class="score-row"><span>Needs Your Review</span><span class="score-val">${ctx.humanAttention.length}</span></div>
          <div class="score-row"><span>Open Backlog / Issues</span><span class="score-val">${ctx.issues.length}</span></div>
        </aside>
      </section>

      <section class="col-center">
        <figure class="lead-photo">
          <div class="photo-plate">
            <img src="${pressPhotoUri}" alt="Black-and-white press photograph of an overnight newsroom" />
          </div>
          <div class="photo-credit">${escapeHtml(appName)} — Overnight Codebase Edition</div>
          <figcaption class="photo-cutline"><strong>OVERNIGHT IN ${escapeHtml(appName.toUpperCase())} —</strong> ${
            ctx.fixed.length > 0
              ? `${ctx.fixed.length} verified ${ctx.fixed.length === 1 ? "change" : "changes"} kept${
                  ctx.rejected.length > 0 ? ` and ${ctx.rejected.length} rolled back cleanly` : ""
                } as of ${escapeHtml(timeUtc)}. Click any change below to expand its code diff.`
              : `Repository checked at ${escapeHtml(timeUtc)} with no unverified changes left on disk.`
          }</figcaption>
        </figure>

        <h2 class="section-rubric">What Changed in ${escapeHtml(appName)}</h2>
        ${renderFixedDispatchesHtml(ctx.fixed, ctx.editorial)}
      </section>

      <aside class="col-right">
        <section class="sidebar-block">
          <h2 class="section-rubric">Left Untouched (Rolled Back)</h2>
          ${renderRetractionsHtml(ctx.rejected, ctx.editorial)}
        </section>

        ${renderMemoryMorgueHtml(ctx.memorySkipped)}

        <section class="sidebar-block">
          <h2 class="section-rubric">Waiting for Your Review</h2>
          ${renderHumanBlotterHtml(ctx.humanAttention)}
        </section>
      </aside>
    </div>

    <section class="ledger-section">
      <h2 class="section-rubric">Still Open in ${escapeHtml(appName)} (${ctx.issues.length} ${
        ctx.issues.length === 1 ? "item" : "items"
      })</h2>
      ${
        ctx.issues.length === 0
          ? `<p class="empty-note">Zero open issues left in ${escapeHtml(appName)}.</p>`
          : `<details class="patch-clipping">
        <summary>View remaining open backlog &amp; SonarQube items (${ctx.issues.length})</summary>
        <table>
          <thead><tr><th>#</th><th>ID</th><th>Severity</th><th>Type</th><th>Mode</th><th>File</th><th>Rule</th><th>Description</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </details>`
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

export function buildEditorialPrompt(result, meta = {}) {
  const ctx = normalizeMeta(result, meta);
  const appName = repoDisplayName(ctx.projectKey);
  const keptPayload = ctx.fixed.map((i) => ({
    key: i.key,
    file: i.file,
    type: i.type,
    severity: i.severity,
    message: i.message,
    diff: String(i.diff ?? "").slice(0, 700)
  }));
  const revertedPayload = ctx.rejected.map((i) => ({
    key: i.key,
    file: i.file,
    type: i.type,
    message: i.message,
    reason: i.reason,
    failingConditions: formatFailingConditions(i.gate?.conditions)
  }));

  return [
    `You are the morning newspaper editor writing a clear, natural-language morning briefing for the developer of the "${appName}" app (${ctx.projectKey}).`,
    `Write ABOUT WHAT ACTUALLY HAPPENED TO THE ${appName.toUpperCase()} APP AND CODEBASE last night — NOT about the Night Shift automation system.`,
    `Do NOT use robotic SonarQube rule text or fake teletype/newsroom jargon. Write like a smart, helpful senior engineer leaving a morning briefing note in newspaper style.`,
    `Explain in plain English what changed in ${appName}, why it matters to users or developers, what was left untouched (rolled back) and why, and what (if anything) the developer needs to do this morning.`,
    ``,
    `Return ONLY valid JSON (no markdown fences, no commentary) matching this exact schema:`,
    `{`,
    `  "headline": "Crisp, natural front-page headline about what happened in ${appName} overnight",`,
    `  "deck": "1-2 sentence plain-English summary of the real impact on ${appName}",`,
    `  "byline": "Written by Tirion Morning Editor",`,
    `  "leadParagraphs": ["Paragraph 1 telling the developer what actually changed in ${appName} last night.", "Paragraph 2 summarizing what stayed untouched or any notable highlights."],`,
    `  "morningAction": "1-2 clear sentences telling the developer what they need to do this morning.",`,
    `  "stories": {`,
    `    "<issueKey>": { "area": "Short app area like Chat, Friends, Nudges, Encryption, Window UI", "headline": "Plain-English headline of what changed", "summary": "2-3 natural sentences explaining what the bug/gap was and what actually changed in ${appName}." }`,
    `  },`,
    `  "rollbacks": {`,
    `    "<issueKey>": { "headline": "Plain-English headline of what stayed untouched", "summary": "1-2 natural sentences explaining why it was safely rolled back." }`,
    `  }`,
    `}`,
    ``,
    `Overnight changes kept in ${appName} (${keptPayload.length}):`,
    JSON.stringify(keptPayload, null, 2),
    ``,
    `Attempts rolled back / left untouched (${revertedPayload.length}):`,
    JSON.stringify(revertedPayload, null, 2)
  ].join("\n");
}

function parseEditorialJson(rawText) {
  if (!rawText || typeof rawText !== "string") {
    return null;
  }
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    return null;
  }
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    if (parsed && typeof parsed === "object" && typeof parsed.headline === "string") {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

export async function generateTirionEditorial({
  result,
  meta = {},
  config = {},
  workspaceRoot,
  execRunner = runExecutable
}) {
  const prompt = buildEditorialPrompt(result, meta);
  const command = config.tirionCommand || "tirion";
  const args = [
    "--prompt",
    prompt,
    "--cd",
    workspaceRoot || process.cwd(),
    "--access",
    config.tirionAccess || "workspace",
    "--prompt-permission-mode",
    config.tirionPermissionMode || "allow-and-record"
  ];
  const res = await execRunner({
    command,
    args,
    cwd: workspaceRoot || process.cwd(),
    timeoutMs: Math.min(config.tirionTimeoutMs ?? 120_000, 120_000)
  });
  if (!res.ok) {
    return null;
  }
  return parseEditorialJson(res.stdout);
}
