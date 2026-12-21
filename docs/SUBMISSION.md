# Night Shift submission checklist

## Repository

- Public GitHub repo: https://github.com/titodoni/rondamalam
- Open-source license: MIT (`LICENSE`)
- README with setup, env vars, architecture, crash/resume, SonarQube, and hackathon notes
- No secrets committed (`.env`, `.omega-state/` ignored)
- `runs/` tracked so judges can inspect the overnight logs

## SonarQube

- SonarCloud project key: `titodoni_rondamalam`
- Organization: `titodoni`
- Quality gate enforced in CI by `.github/workflows/sonar.yml` with `sonar.qualitygate.wait=true`
- Required GitHub Actions secret: `SONAR_TOKEN` (add in repository Settings -> Secrets and variables -> Actions); until added, CI runs tests and skips the scan with a warning
- If the SonarCloud project has Automatic Analysis enabled, disable it so the GitHub Actions analysis reports the gate
- Confirm the quality gate is `Passed` on `main` after the first workflow run
- Live verification: `runs/live-demo/` shows the initial live run where all 4 fixes were rejected because the live `SONAR_TOKEN` leaked into the local test subprocess; `runs/live-demo-2/` shows 3 fixes kept and 1 rejected when the quality gate flagged duplicated lines. After extracting the shared `sonarUrl` helper, a fresh live scan passed the quality gate with 0 open issues, 100% new-code coverage, and 0% new-code duplication.

## Unattended run

```bash
cp .env.example .env
# Fill SONAR_TOKEN, SONAR_ORGANIZATION=titodoni, SONAR_PROJECT_KEY=titodoni_rondamalam
nohup npm run soak -- --duration-minutes 360 --interval-minutes 10 --run-prefix night-shift > runs/soak-process.log 2>&1 &
```

After 6 hours, commit `runs/soak.jsonl`, `runs/soak-summary.md`, `runs/latest-newspaper.html`, and the `events.jsonl` / `morning-report.md` / `newspaper.html` / `tirion/*.log` / `sonar-analysis/*.log` artifacts for the overnight runs. The log timestamps must span at least 6 hours.

> **Status (2026-12-21 13:03 UTC / 20:03 WIB):** live Triage/Fixer verification is complete. The 6-hour unattended soak is **running** (PID 17349 tree; started **19:36 WIB / 12:36 UTC**, ends **01:36 WIB / 18:36 UTC**). A duplicate soak process was killed at 12:46 UTC so only one writer remains. Morning tasks after wake-up: re-shoot the soak wrap-up shot, commit `runs/soak.jsonl`, `runs/soak-summary.md`, the overnight `runs/night-shift-*` runs, and `runs/latest-*`; confirm the log spans at least 6 hours.

## Pull-the-plug proof

See `docs/DEMO_SCRIPT.md`; automated proof is `test/resume.test.js` (`npm test`).

## Demo video (<= 3 minutes)

Follow `docs/DEMO_SCRIPT.md`. Recording status (updated 2026-12-21 13:03 UTC):

- Shots 1–3: README + `package.json` deps, `npm run check`, SonarCloud gate Passed — recorded.
- Shot 4: live agents at work on `titodoni_buzz` (`runs/demo-buzz-live/`, 8 issues ranked, fixed `BuddyPanels.tsx:104`, gate OK 141s) — recorded.
- Shot 5: Tirion log + `git diff` proof — recorded.
- Shot 6: pull-the-plug `runs/pull-the-plug-live-3/` (killed after Triage checkpoint, `npm run resume` finished Fixer + Reporter, `triage` started once, fixed `FriendListItem.tsx:47`, gate OK 124s) — recorded.
- Shot 7: soak wrap-up — **pending**, re-shoot in the morning after soak ends at 01:36 WIB / 18:36 UTC.
- Edit: speed up Sonar gate waits (~140s each), splice shots in order, keep total <= 3:00, upload to YouTube/Loom unlisted or public, keep link for submission form.

## Submit

- Public repo URL
- SonarCloud project URL
- Demo video URL
- Link to the `runs/` overnight log
- Tirion / Omega feedback form
- Optional bonus: X and LinkedIn posts tagging the sponsors
