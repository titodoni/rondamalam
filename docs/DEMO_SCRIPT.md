# 3-minute demo video script

Goal: show Tirion building/fixing with SonarQube checks, the Omega agents working together, the SonarQube quality gate passing, the pull-the-plug test, and the morning report. Keep it under 3 minutes.

## Before recording

- `.env` contains live `SONAR_TOKEN`, `SONAR_ORGANIZATION=titodoni`, `SONAR_PROJECT_KEY=titodoni_rondamalam`.
- `tirion` is on `PATH` and authenticated for headless use.
- SonarCloud project `titodoni_rondamalam` shows a passing quality gate on `main`.
- `npm test` passes and `coverage/lcov.info` exists.

## Shot list

1. **0:00-0:25 - Setup and proof of stack.** Show `README.md`, `package.json` dependencies (`@future-agi/omega-*` only), and `.github/workflows/sonar.yml`. Mention the agents run on Omega and hand fixes to Tirion.
2. **0:25-0:55 - Tirion builds with SonarQube checks.** Run `tirion --prompt "..."` or show a short clip of Tirion editing the repo, then run `npm run check` and show tests + coverage passing. Run `sonar-scanner` or show the passing GitHub Actions SonarQube job.
3. **0:55-1:35 - Agents at work.** Run `npm run demo -- --run-id demo-live` with live SonarQube credentials. Show the Triage agent ranking issues and the Fixer agent invoking Tirion, keeping a gate-passing fix or reverting a rejected one, and the report in `runs/demo-live/morning-report.md`.
4. **1:35-2:20 - Pull-the-plug test.** Start a run, kill it after the Triage checkpoint (`kill -9 <pid>`), then run `npm run resume -- <runId>` (or `npm run tick`). Show in `runs/<runId>/events.jsonl` that `triage` started once while `fixer` completed and the report was written. The automated equivalent is `npm test`, which includes `test/resume.test.js`.
5. **2:20-2:50 - Morning report and SonarQube gate.** Open `runs/latest-report.md` (fixed, rejected and why, needs human attention, sample-mode notice if applicable) and the SonarCloud quality gate Passed page.
6. **2:50-3:00 - Wrap-up.** Show the 6-hour log in `runs/soak.jsonl` and mention the repo URL.

## Pull-the-plug commands

```bash
# Terminal 1: start a shift and note the PID
npm run demo -- --run-id pull-the-plug-demo &
PID=$!

# Wait until the checkpoint has triage completed, then kill the process
kill -9 $PID

# Terminal 2: resume from the saved checkpoint
npm run resume -- pull-the-plug-demo
```

Check the log:

```bash
grep -c '"kind":"workflow.step.started"' runs/pull-the-plug-demo/events.jsonl
grep '"nodeId":"triage"' runs/pull-the-plug-demo/events.jsonl
grep '"nodeId":"fixer"' runs/pull-the-plug-demo/events.jsonl
```
