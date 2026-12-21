# 3-minute demo video script

Goal: show Tirion building/fixing with SonarQube checks, the Omega agents working together, the SonarQube quality gate passing, the pull-the-plug test, and the morning report. Keep it under 3 minutes.

## Recording status (updated 2026-12-21 13:03 UTC / 20:03 WIB)

- Shots 1–3 recorded: README + `package.json` deps, `npm run check` (35 tests pass), SonarCloud gate Passed.
- Shot 4 recorded: live agent run on `titodoni_buzz` (`runs/demo-buzz-live/`, 8 issues ranked, fixed `BuddyPanels.tsx:104`, live gate OK 141s).
- Shot 5 recorded: Tirion log + `git diff` proof from `runs/demo-buzz-live/tirion/`.
- Shot 6 recorded: pull-the-plug `runs/pull-the-plug-live-3/` — killed after Triage checkpoint, `npm run resume` finished Fixer + Reporter, `triage` started once, fixed `FriendListItem.tsx:47`, live gate OK 124s.
- **Shot 7 pending:** re-shoot the soak wrap-up in the morning, after the 6-hour soak ends at **01:36 WIB (18:36 UTC, 2026-12-21)**. Soak started **19:36 WIB (12:36 UTC)**.
- Soak note: `titodoni_rondamalam` has 0 open Sonar issues, so soak shifts complete cleanly with 0 fixes; live fix activity is shown from the `titodoni_buzz` runs above.

## Before recording

- `.env` contains live `SONAR_TOKEN`, `SONAR_ORGANIZATION=titodoni`, `SONAR_PROJECT_KEY=titodoni_rondamalam`.
- `tirion` is on `PATH` and authenticated for headless use.
- SonarCloud project `titodoni_rondamalam` shows a passing quality gate on `main`.
- `npm test` passes and `coverage/lcov.info` exists.
- For visible agent fixes, target the `titodoni_buzz` SonarCloud project at `.omega-state/targets/buzz` (10 open issues; `titodoni_rondamalam` is clean).

## Shot list (final order, ~2:50)

1. **0:00-0:20 - Setup and proof of stack.** Show `README.md` top and `package.json` dependencies (`@future-agi/omega-*` only). Mention the agents run on Omega and hand fixes to Tirion.
2. **0:20-0:45 - Checks and SonarQube gate.** Run `npm run check` and show 35 tests + coverage passing. Show the SonarCloud `titodoni_rondamalam` quality gate Passed page.
3. **0:45-1:35 - Agents at work.** Run the live buzz shift (command below, new run id), show Triage ranking 8 issues and Fixer invoking Tirion, gate OK, then `cat runs/demo-buzz-live/morning-report.md`. Speed up gate waits in edit.
4. **1:35-1:55 - Tirion building proof.** Show `cat runs/demo-buzz-live/tirion/*.log | head -30` and `git -C .omega-state/targets/buzz diff -- components/friends/BuddyPanels.tsx`: Tirion read file, applied patch, ran typecheck/lint, passed local checks.
5. **1:55-2:40 - Pull-the-plug test.** Start a live buzz run, Ctrl+C after `checkpoint saved: completed=[input, triage] -> next=[fixer]`, run `npm run resume`, wait for `status: succeeded` + report path. Show `grep '"kind":"workflow.step.started"' runs/pull-the-plug-live-3/events.jsonl | grep -o '"nodeId":"[a-z]*"' | sort | uniq -c` (triage once, fixer killed+resumed) and `ls runs/pull-the-plug-live-3/morning-report.md`. Automated equivalent: `test/resume.test.js` in `npm test`.
6. **2:40-2:50 - Morning Newspaper + wrap-up.** Open `runs/latest-newspaper.html` (**The Night Shift Gazette**) briefly, then `cat runs/soak-summary.md` showing the full 6-hour soak span, and mention repo URL `github.com/titodoni/rondamalam`. Re-shoot this shot after 01:36 WIB.

## Agent run commands (buzz project, live SonarQube)

```bash
cd /home/tito/tirion && node src/index.js run \
  --run-id demo-buzz-live \
  --workspace-root /home/tito/tirion/.omega-state/targets/buzz \
  --runs-dir /home/tito/tirion/runs \
  --state-dir /home/tito/tirion/.omega-state \
  --project-key titodoni_buzz \
  --organization titodoni \
  --local-check "npm test && npm run typecheck" \
  --max-issues 1
```

## Pull-the-plug commands

```bash
# 1. Start a live shift watching buzz (use a fresh run id per take)
node src/index.js run \
  --run-id pull-the-plug-live-3 \
  --workspace-root /home/tito/tirion/.omega-state/targets/buzz \
  --runs-dir /home/tito/tirion/runs \
  --state-dir /home/tito/tirion/.omega-state \
  --project-key titodoni_buzz \
  --organization titodoni \
  --local-check "npm test && npm run typecheck" \
  --max-issues 1

# 2. As soon as you see:
#    checkpoint saved: completed=[input, triage] -> next=[fixer]
#    Press Ctrl+C (or kill -9) right in the middle of the job!

# 3. Resume from the saved checkpoint (remembers workspace, project key, and checks automatically):
npm run resume

# 4. Verify: triage started once; fixer started twice (killed + resumed); report exists
grep '"kind":"workflow.step.started"' runs/pull-the-plug-live-3/events.jsonl | grep -o '"nodeId":"[a-z]*"' | sort | uniq -c
ls runs/pull-the-plug-live-3/morning-report.md
```

## Morning wrap-up shot (after 01:36 WIB / 18:36 UTC)

```bash
date -u
cat runs/soak-summary.md
tail -5 runs/soak.jsonl
```

Say: "Six-hour unattended soak log proves the agents worked alone overnight. Repo github.com/titodoni/rondamalam."

Then commit the overnight artifacts (`runs/soak.jsonl`, `runs/soak-summary.md`, overnight `runs/night-shift-*` dirs, `runs/latest-*`), upload the edited video (<= 3:00) to YouTube/Loom unlisted, and fill the submission form.
