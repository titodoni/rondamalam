# 3-minute demo video script & Antigravity recording order

Goal: show Tirion building the project and fixing/building code overnight, the three Omega agents handing off work with crash-safe checkpoints and cross-shift memory, live SonarQube quality-gate verification, the pull-the-plug test, the 6.25-hour run log, and **The Night Shift Gazette** Morning Newspaper — all in **<= 3:00**.

## Antigravity App Recording Order (record in this exact sequence)

Set up two clean views in Antigravity (Editor/Terminal + Browser tab for SonarCloud & Morning Newspaper). Record each clip cleanly, then splice in order (total target: **2:45–2:55**):

| Order | Clip | Target Length | Where to Record | Exact Action / Command to Show | What to Say (1–2 sentences) |
| --- | --- | --- | --- | --- | --- |
| **1** | **Hook & Stack Proof** | `0:00–0:20` (20s) | Antigravity Editor (`README.md` + `package.json`) | Show `package.json` (`@future-agi/omega-core`, `omega-sdk`, `omega-memory` only) and `night-shift-backlog.json`. | "Meet Omega Night Shift: three Omega agents that triage SonarQube issues and backlog build tasks overnight, hand every code edit to Tirion, and only keep changes that pass tests, Next.js build, and the live SonarQube quality gate." |
| **2** | **Built with Tirion + SonarCloud Gate** | `0:20–0:45` (25s) | Antigravity Terminal + Browser (SonarCloud) | Run `npm run check` (43/43 tests passing, ~93% coverage), show `git log -n 5 --oneline` (Tirion-built commits), then switch to SonarCloud `titodoni_rondamalam` showing **Quality Gate: Passed** on `main`. | "Tirion CLI built the project and its build-backlog + cross-shift memory upgrades. All 43 tests pass with 93% coverage, and the SonarCloud quality gate is green on main." |
| **3** | **Agents + Tirion at Work (Build & Fix)** | `0:45–1:25` (40s) | Antigravity Editor/Terminal | Show a live shift report & Tirion session log: `cat runs/night-shift-v2-002-20261221T230711663Z/morning-report.md` (CRITICAL bug fix in `profileMerge.ts` + Gate OK) and `head -n 30 runs/night-shift-v2-012-20261222T043653349Z/tirion/BUILD-004.log` (Tirion building 265 lines of new unit tests). | "Each shift, Triage fetches live SonarQube issues and backlog tasks, hands them through Omega memory to the Fixer, and invokes `tirion --prompt` headlessly. Tirion both fixes bugs and builds new unit test suites, gated by Vitest, TypeScript, Next.js build, and live SonarQube scans." |
| **4** | **Pull-the-Plug Live Crash & Resume** | `1:25–2:10` (45s) | Already-recorded `pull-the-plug-live-4` take (or replay proof in Antigravity Terminal) | Splice your recorded `Ctrl+C` + `npm run resume` clip from `pull-the-plug-live-4` (speed up the 200s build/gate wait to 8x), then show proof: `bash /tmp/ptp-proof.sh` (`1 triage`, `2 fixer`, `1 reporter`, snapshot recovered, `BUILD-002` kept with `Gate: OK`). | "Here's the pull-the-plug test: I hit Ctrl+C right after the Triage checkpoint while Tirion is running. `npm run resume` skips Triage completely, restores the interrupted snapshot, finishes `BUILD-002` with Tirion, and passes the live SonarQube quality gate." |
| **5** | **6.25-Hour Unattended Soak Proof** | `2:10–2:30` (20s) | Antigravity Terminal | Run `cat runs/soak-summary.md` and `tail -n 6 runs/soak.jsonl` (highlight `6.25h`, `12/12 succeeded`, `9 fixed`, `3 rejected & reverted`, `41 skipped via Omega memory`). | "Left running unattended for 6.25 hours across 12 paced shifts: 9 builds and fixes passed live SonarQube gates, 3 unsafe/failing changes were honestly reverted, and Omega memory skipped 41 already-processed items so zero work was wasted." |
| **6** | **Morning Newspaper Handover & Wrap-Up** | `2:30–2:55` (25s) | Browser (`runs/latest-newspaper.html` & `runs/pull-the-plug-live-4/newspaper.html`) | Scroll **The Night Shift Gazette** broadsheet (front-page headline, diff clippings, honest Corrections & Retractions column, Omega Memory box, Crash Recovery badge). End on GitHub repo URL `github.com/titodoni/rondamalam`. | "Every morning ends with The Night Shift Gazette — a printable broadsheet newspaper showing diffs, honest rollbacks, and crash recovery. Built with Tirion, running on Omega, open-source at github.com/titodoni/rondamalam." |

## Quick Terminal Commands for Recording Clips 2, 3, 4, 5

```bash
# Clip 2: Tests + coverage + commit history
npm run check
git log -n 5 --oneline

# Clip 3: Live fix diff + Tirion build log
head -n 35 runs/night-shift-v2-002-20261221T230711663Z/morning-report.md
head -n 30 runs/night-shift-v2-012-20261222T043653349Z/tirion/BUILD-004.log

# Clip 4: Pull-the-plug step count & crash-recovery report proof
grep '"kind":"workflow.step.started"' runs/pull-the-plug-live-4/events.jsonl | grep -o '"nodeId":"[a-z]*"' | sort | uniq -c
head -n 35 runs/pull-the-plug-live-4/morning-report.md

# Clip 5: 6.25-hour soak proof
cat runs/soak-summary.md
tail -n 6 runs/soak.jsonl
```

## Recording Checklist

- [x] Clip 4 live pull-the-plug take (`runs/pull-the-plug-live-4/`) recorded (`BUILD-002`, `Gate: OK`, `1 triage / 2 fixer / 1 reporter`)
- [x] 6.25-hour soak finished (`runs/soak-summary.md`, `12/12` shifts, `9 fixed`, `3 reverted`, `41 memory skipped`)
- [ ] Record Clips 1, 2, 3, 5, 6 in Antigravity following the table above
- [ ] Splice all 6 clips in order (`<= 3:00`), speed up wait segments in Clip 4
- [ ] Upload to YouTube/Loom and add link to submission form + X/LinkedIn posts
