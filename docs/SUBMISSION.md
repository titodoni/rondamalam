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

After 6 hours, commit `runs/soak.jsonl` and at least the `events.jsonl`/`morning-report.md` for the overnight runs. The log timestamps must span at least 6 hours.

> **Status:** live Triage/Fixer verification is complete; the 6-hour unattended soak still needs to run before submission so the timestamps span at least 6 hours.

## Pull-the-plug proof

See `docs/DEMO_SCRIPT.md`; automated proof is `test/resume.test.js` (`npm test`).

## Demo video (<= 3 minutes)

Follow `docs/DEMO_SCRIPT.md`. Upload the video (YouTube/Loom unlisted or public) and keep the link ready for the submission form.

## Submit

- Public repo URL
- SonarCloud project URL
- Demo video URL
- Link to the `runs/` overnight log
- Tirion / Omega feedback form
- Optional bonus: X and LinkedIn posts tagging the sponsors
