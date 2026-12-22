# Omega Night Shift: SonarQube triage → Tirion fix → gate-verified morning handover

A crash-safe, three-agent Node.js project built with the future-agi Omega packages for the Night Shift hackathon. The chore is a **nightly SonarQube issue-fixing shift**: a **Triage agent** fetches and ranks open SonarQube issues, a **Fixer agent** recalls triage and cross-shift history from Omega memory, hands each safe issue to Tirion in headless mode, keeps changes only when local checks and the SonarQube quality gate pass (reverting failures), and a **Morning Handover Reporter agent** publishes a diff-aware Markdown report, a self-contained HTML dashboard, and a Slack/Discord webhook digest.

Reference patterns:

- `github.com/future-agi/omega` `examples/cookbook/39-crash-safe-workflow` for the `AgentWorkflowRunner`, checkpoints, and `resume`.
- `github.com/future-agi/omega` `examples/cookbook/41-nightly-scheduled-agent` for the durable nightly schedule gate and idempotent tick.
- `examples/cookbook/52` (run a coding agent's CLI as a worker) for invoking `tirion --prompt` as a tool-backed step.

Challenge GitHub repository: [`titodoni/rondamalam`](https://github.com/titodoni/rondamalam) (repo `rondamalam`).

## What it does

- **Triage agent** calls `triage_sonar_issues` to fetch open issues for the configured project from the SonarQube API (`/api/issues/search`), merges any pending `BUILD_TASK` backlog items from `--backlog-file` / `NIGHT_SHIFT_BACKLOG_FILE` (such as [night-shift-backlog.json](night-shift-backlog.json)), ranks them by severity (BLOCKER → CRITICAL → MAJOR → MINOR → INFO, with file/line/key tie-breakers), and classifies each item as safe to attempt or needing human attention. Unsafe issues include security vulnerabilities/hotspots, a rule denylist, unsupported types, missing or out-of-workspace files, and SonarQube issues without a local line number.
- **Fixer agent** loads the saved triage payload and cross-shift issue history from `@future-agi/omega-memory`, then calls `run_fixer`. Unchanged files (matched by SHA-256, or `"missing"` for not-yet-created backlog targets) that already failed in an earlier shift — as well as previously completed `BUILD_TASK` items — are skipped via Omega memory so unattended 6-hour soak runs never waste Tirion runs repeating completed or known-broken edits. For each actionable safe item it snapshots the workspace, builds a constrained prompt (asking Tirion to fix the issue or build the backlog task and add/update unit tests), runs `tirion --prompt … --cd … --access … --prompt-permission-mode …`, runs local checks (`npm run check` by default, or `npm test && npm run typecheck && npx next build --webpack`), checks a fresh SonarQube quality gate, captures a unified diff snippet for kept changes (including newly created files), or reverts failing changes from the snapshot and logs the failing gate metrics.
- **Morning Handover Reporter agent** recalls shift history from `@future-agi/omega-memory` and calls `render_morning_handover` to publish:
  - `runs/<runId>/newspaper.html` and `runs/latest-newspaper.html` (**The Night Shift Gazette** — a printable A4/Letter broadsheet Morning Newspaper with `@media print` ink-saving typography, dynamic front-page banner headline, typeset diff clippings, a "Corrections & Retractions" rollback column, and an Omega Memory morgue box),
  - `runs/<runId>/morning-report.md` and `runs/latest-report.md` (with kept fix unified diffs, honest failure reasons + failing SonarQube gate metrics, cross-shift memory skips, human-attention items, and ranked triage table),
  - `runs/<runId>/digest.json` and `runs/latest-digest.json` (plus automatic POST delivery when `MORNING_WEBHOOK_URL` is configured for Slack or Discord).
- **Sample mode without credentials**: if `SONAR_TOKEN` is not configured, triage falls back to the bundled `src/sample-issues.json` list and the report says clearly that sample mode was used and that local checks acted as the quality gate proxy. If a token *is* configured but the SonarQube API fails, the run does **not** silently substitute sample data; the error is surfaced in the report under Needs Human Attention.
- **Morning report**: written to `runs/<runId>/morning-report.md` (and `runs/latest-report.md`) with issues fixed, issues rejected and why, what needs human attention, and the full triage ranking.
- **Crash-safe workflow**: Omega workflow checkpoints are written atomically to `.omega-state/checkpoints/<runId>.json`; a restarted process calls `resume` and continues from the first unfinished node instead of rerunning completed agents. A per-issue progress ledger in `.omega-state/progress/<runId>.json` also skips already fixed/rejected issues and restores interrupted snapshots.
- **Timestamped step log**: every workflow and fix event is appended to `runs/<runId>/events.jsonl`, checkpoint summaries to `runs/<runId>/checkpoints.jsonl`, plus `triage.json`, `fix-results.json`, Tirion logs under `runs/<runId>/tirion/`, and Sonar analysis logs under `runs/<runId>/sonar-analysis/`.
- **Nightly schedule**: an idempotent `tick` command backed by `schedule.json` and `runs/schedule.jsonl`. A successful tick advances `lastRunAt`; a repeated tick in the same window is a no-op; a failed tick leaves `lastRunAt` unchanged so the next tick retries/resumes.
- **Keyless model by default**: the default Omega model is a deterministic scripted model so setup and tests need no model API key. Set `OMEGA_LIVE_MODEL` plus provider credentials to use a live model through `liveOrScripted`.

## Setup

Requires Node.js 22.18 or newer, and the [Tirion](https://github.com/tirioncode/tirion) CLI on `PATH` for actual fix attempts (a missing/failed Tirion invocation is logged as a rejected issue rather than crashing the shift).

```bash
npm install
cp .env.example .env
npm test
npm run demo
```

`npm install` installs only `@future-agi/omega-core`, `@future-agi/omega-sdk`, and `@future-agi/omega-memory` from npm. Nothing from the `@omega` scope is installed.

## Commands

```bash
# Run one shift now (default command; also available as npm start)
npm run demo

# Run with an explicit id
node src/index.js run --run-id my-shift

# Resume the latest saved run (or name one)
npm run resume
npm run resume -- my-shift

# Nightly schedule gate: runs only when due, updates lastRunAt on success
npm run tick
npm run tick -- --now 2026-09-23T02:00:07Z

# 6-hour unattended soak: repeat shifts every 10 minutes, logging to runs/soak.jsonl
npm run soak
npm run soak -- --duration-minutes 360 --interval-minutes 10
npm run soak -- --duration-minutes 360 --interval-minutes 10 --run-prefix night-shift

# Export the printable A4 Morning Newspaper PDF or send directly to a physical CUPS printer
npm run print
npm run print -- --lp
npm run print -- --printer Office_LaserJet
npm run print -- --pdf runs/morning-edition.pdf

# Create schedule.json if it is missing
node src/index.js init --now 2026-09-23T15:00:00Z
```

Useful flags for `run`, `resume`, and `tick`: `--workspace-root <path>`, `--runs-dir <path>`, `--state-dir <path>`, `--schedule-file <path>`, `--run-id <id>`, `--now <iso timestamp>`.

### Nightly cron example

```cron
0 2 * * * cd /path/to/omega-night-shift && /usr/bin/npm run tick >> runs/cron.log 2>&1
```

`tick` exits `0` when the run is not due or succeeds, and `2` when the workflow fails. Because `schedule.json` is only advanced after success, the next tick retries the same scheduled slot and resumes from the saved checkpoint when one exists.

## Environment variables

Copy `.env.example` to `.env`; the CLI loads `.env` automatically when present.

| Variable | Default | Purpose |
| --- | --- | --- |
| `OMEGA_LIVE_MODEL` | unset | Optional live model spec (e.g. `openrouter`, `openai:gpt-4o-mini`, `google:gemini-2.5-flash`); unset uses the keyless scripted model. |
| `OPENAI_API_KEY` | unset | Credential for an OpenAI live model (`OPENROUTER_API_KEY`, `GEMINI_API_KEY`, etc. also supported). |
| `MORNING_WEBHOOK_URL` | unset | Optional Slack or Discord incoming webhook URL for Morning Handover digest delivery. |
| `OMEGA_WORKSPACE_ROOT` | current directory | Repository/workspace the agents operate on. |
| `OMEGA_RUNS_DIR` | `runs` | Timestamped logs, reports, Tirion logs, and analysis logs. |
| `OMEGA_STATE_DIR` | `.omega-state` | Checkpoints, run state, progress ledger, snapshots, and Omega memory. |
| `OMEGA_SCHEDULE_FILE` | `schedule.json` | Nightly schedule state. |
| `OMEGA_SCHEDULE_HOUR_UTC` | `2` | Daily UTC hour for the schedule (0-23). |
| `SONAR_TOKEN` | unset | SonarQube API token. When empty, triage uses the bundled sample issue list. |
| `SONAR_HOST_URL` | `https://sonarcloud.io` | SonarQube host. |
| `SONAR_PROJECT_KEY` | `sonar.projectKey` from `sonar-project.properties` | Project key to query and gate-check. |
| `SONAR_ORGANIZATION` | unset | SonarCloud organization key, when required. |
| `SONAR_ANALYSIS_COMMAND` | `sonar-scanner` (`npx --yes sonarqube-scanner` in `.env.example`) | Command run to produce a fresh analysis before checking the gate. |
| `SONAR_ANALYSIS_TIMEOUT_MS` | `300000` | Analysis command timeout. |
| `SONAR_GATE_TIMEOUT_MS` | `120000` | How long to wait for a fresh analysis/quality gate. |
| `SONAR_GATE_POLL_MS` | `3000` | Poll interval while waiting for the fresh analysis. |
| `TIRION_COMMAND` | `tirion` | Headless Tirion executable. |
| `TIRION_TIMEOUT_MS` | `300000` | Per-issue Tirion timeout. |
| `TIRION_PERMISSION_MODE` | `allow-and-record` | Passed to `tirion --prompt-permission-mode`. |
| `TIRION_ACCESS` | `workspace` | Passed to `tirion --access`. |
| `LOCAL_CHECK_COMMAND` | `npm run check` | Local checks run before the quality gate. |
| `LOCAL_CHECK_TIMEOUT_MS` | `120000` | Local check timeout. |
| `NIGHT_SHIFT_BACKLOG_FILE` | unset | Optional JSON file of `BUILD_TASK` backlog items merged into triage alongside live SonarQube issues (`--backlog-file`). |
| `MAX_ISSUES_PER_SHIFT` | `0` (unlimited) | Cap on Tirion attempts per shift (`--max-issues 1` spreads work evenly across a 6-hour soak). |

## Project layout

```text
src/
  index.js        CLI: run, resume, tick, soak, init, print, demo
  audit.js        3-agent Omega workflow definition, checkpoints, resume, handover finalization
  agents.js       Triage, Fixer, and Morning Handover Reporter agents plus live/scripted model
  tools.js        triage_sonar_issues, recall_audit_notes, run_fixer, render_morning_handover
  sonar.js        SonarQube API client, sample fallback, ranking, safety classification
  fixer.js        Fix loop, snapshots, Tirion prompts, diff capture, progress ledger
  report.js       Printable broadsheet Morning Newspaper HTML, diff-aware Markdown report, webhook digest
  printer.js      Direct A4 PDF rendering (headless Chrome) and physical CUPS printer spooling (lp)
  gate.js         Local-check proxy and live SonarQube analysis/quality-gate polling
  snapshot.js     Workspace snapshot, SHA-256 fingerprinting, unified diff snippets, safe revert
  command.js      Bounded child-process runner for Tirion, checks, and scanner
  memory.js       Shared Omega memory for triage handoff and cross-shift rejection skipping
  schedule.js     Nightly due check and idempotent tick
  soak.js         6-hour unattended shift loop with soak.jsonl and soak-summary.md logging
  logging.js      Atomic JSON writes and JSONL event appends
  config.js       Path, SonarQube, Tirion, webhook, and environment resolution
  sample-issues.json  Bundled issues used when no SONAR_TOKEN is configured
test/             Node test runner tests (workflow, crash/resume, SonarQube, gate, fixer)
test/fixtures/    Test-only crash helper
samples/          Sample target file referenced by the bundled issue list
runs/             Generated timestamped logs, reports, and Tirion/analysis logs
.omega-state/     Generated checkpoints, run state, progress, snapshots, and memory
schedule.json     Nightly schedule state
sonar-project.properties
```

## 6-hour unattended run

The hackathon requires the agents to work on their own for at least 6 hours with a log. `npm run soak` runs repeated crash-safe shifts for 6 hours by default, one every 10 minutes, and appends start/finish events to `runs/soak.jsonl`. Each shift also writes its own timestamped `runs/<runId>/events.jsonl` and morning report, so the whole overnight session is preserved in `runs/`.

Start it with live SonarQube credentials in `.env` and leave it running:

```bash
nohup npm run soak -- --duration-minutes 360 --interval-minutes 10 --run-prefix night-shift > runs/soak-process.log 2>&1 &
```

Use `--max-runs 1` for a quick smoke test. `runs/` is intentionally tracked in Git so the overnight log can be committed for judging; `.env` and `.omega-state/` remain ignored.

## Crash and resume

The test suite includes a real child-process crash: the child kills itself immediately after the Triage checkpoint is persisted. The test verifies that the checkpoint names `triage` as completed and `fixer` as next, then resumes in a fresh process and confirms the Triage step ran only once while the Fixer finished and wrote the report. Shared memory retains exactly one triage record for the run.

Manual recovery:

```bash
npm run resume
```

## SonarQube

This repository is connected to the SonarCloud project `titodoni_rondamalam` (organization `titodoni`) in `sonar-project.properties`. The GitHub Actions workflow in `.github/workflows/sonar.yml` runs `npm ci`, `npm run test:coverage`, and `SonarSource/sonarqube-scan-action@v5` on pushes and pull requests to `main`, and `sonar.qualitygate.wait=true` makes the workflow wait for and enforce the quality gate. Add a repository secret named `SONAR_TOKEN` in GitHub Actions; the scan step skips with a warning until the secret exists. If the SonarCloud project has Automatic Analysis enabled, turn it off so the CI analysis is the one that reports the gate.

`sonar-project.properties` points SonarQube at `src`, `test`, and the LCOV report generated by the test suite. Generate coverage and run the scanner with your normal SonarQube credentials:

```bash
npm run test:coverage
npx --yes sonarqube-scanner
```

Set `SONAR_HOST_URL`, `SONAR_TOKEN`, and (for SonarCloud) `SONAR_ORGANIZATION` in your environment or scanner configuration. The `npm run check` script runs the coverage suite that the quality gate depends on.

## Night Shift hackathon notes

- Built primarily with **Tirion** (and invokes `tirion --prompt` headlessly as the runtime code-building & code-fixing worker) and runs the three-agent team on **Omega**. *(Other AI tools used per FAQ disclosure: Google Antigravity assisted with orchestration, printable B&W Morning Newspaper broadsheet layout, and submission docs; Tirion CLI implemented the core project, build-backlog support, and cross-shift memory fixes.)*
- Challenge repository: public repo `titodoni/rondamalam` with an MIT `LICENSE`, README, and no committed secrets.
- **6.25-hour unattended soak completed (`runs/soak.jsonl` & `runs/soak-summary.md`):** 12/12 shifts succeeded across `2026-12-21T22:31:54Z` → `2026-12-22T04:46:54Z` (**6.25h**) targeting `titodoni_buzz` with `--backlog-file night-shift-backlog.json --max-issues 1 --interval-minutes 30` and `npm test && npm run typecheck && npx next build --webpack` + live SonarQube gating. Outcomes: **9 kept fixes & newly built unit test suites (`Gate: OK`)**, **3 honest rollbacks** (quality gate / transient fetch error), and **41 cross-shift Omega memory skips** (`runs/night-shift-v2-001-*` through `runs/night-shift-v2-012-*`).
- **Pull-the-plug proof:** live crash-resume run recorded in `runs/pull-the-plug-live-4/` (killed mid-run after Triage checkpoint while Tirion was invoked on `BUILD-002`; `npm run resume` skipped completed `triage`, restored the interrupted snapshot, completed `BUILD-002` with live SonarQube `Gate: OK`, and published the crash-recovery Morning Newspaper). Automated child-process crash/resume test in `test/resume.test.js`.
- Demo video must be 3 minutes or less and show Tirion, the agents at work, the SonarQube quality gate, and the pull-the-plug test (see `docs/DEMO_SCRIPT.md`).
