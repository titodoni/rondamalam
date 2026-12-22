# Night Shift submission checklist

## Repository

- Public GitHub repo: https://github.com/titodoni/rondamalam
- Open-source license: MIT (`LICENSE`)
- README with setup, env vars, architecture, crash/resume, SonarQube, and hackathon notes
- No secrets committed (`.env`, `.omega-state/` ignored)
- `runs/` tracked so judges can inspect the full 6.25-hour logs and pull-the-plug proofs

## SonarQube

- SonarCloud project key: `titodoni_rondamalam`
- Organization: `titodoni`
- Quality gate enforced in CI by `.github/workflows/sonar.yml` with `sonar.qualitygate.wait=true`
- Live verification on `titodoni_rondamalam`: `npm run check` runs 43 unit/integration tests with ~93% line coverage (`coverage/lcov.info`), and GitHub Actions verifies the SonarCloud quality gate passes on `main`.
- Live runtime gating on target repo `titodoni_buzz`: every shift runs `npm test && npm run typecheck && npx next build --webpack`, then triggers `sonarqube-scanner` and polls SonarCloud's `/api/qualitygates/project_status` before keeping any edit.

## Unattended 6.25-hour run (COMPLETED)

- **Master log:** `runs/soak.jsonl`
- **Summary report:** `runs/soak-summary.md`
- **Per-shift directories:** `runs/night-shift-v2-001-20261221T223154317Z/` through `runs/night-shift-v2-012-20261222T043653349Z/`
- **Window:** `2026-12-21T22:31:54Z` → `2026-12-22T04:46:54Z` (**6.25 hours**, 12/12 shifts succeeded, 0 failures)
- **Results:**
  - **9 kept builds & SonarQube fixes (`Gate: OK`)** across the 6.25h window (including `BUILD-003`, `BUILD-001`, `BUILD-004` new unit test suites + `CRITICAL`/`MAJOR` bug and code-smell fixes in `profileMerge.ts`, `presence.ts`, `ChatWindow.tsx`, `BuddyPanels.tsx`, `TitleBar.tsx`)
  - **3 honest rollbacks** (2 `new_coverage` gate rejections + 1 transient SonarCloud fetch failure cleanly reverted without corrupting the workspace)
  - **41 cross-shift Omega memory skips** preventing repeated builds or futile retries
- Earlier archived soak logs: `runs/soak-archive-20261221T1236.jsonl`, `runs/soak-archive-20261221T1534.jsonl`, `runs/soak-archive-20261221T1553.jsonl`.

## Pull-the-plug proof (COMPLETED)

- **Live take:** `runs/pull-the-plug-live-4/` — killed mid-run with `Ctrl+C` right after the `triage` checkpoint while Tirion was invoked on `BUILD-002`; `npm run resume` skipped completed `triage`, restored the interrupted snapshot, completed `BUILD-002` (`lib/crypto/__tests__/safetyNumber.test.ts`), passed tests + Next.js webpack build + live SonarQube `Gate: OK` (200.6s), and rendered the crash-recovery Morning Newspaper (`docs/pull-the-plug-newspaper.html`).
- **Automated crash-resume test:** `test/resume.test.js` in `npm test`.

## Morning Report (GitHub Pages)

- Index: `docs/index.html`
- Latest 6.25h soak edition: `docs/newspaper.html` (`runs/latest-newspaper.html`)
- Pull-the-plug crash-recovery edition: `docs/pull-the-plug-newspaper.html` (`runs/pull-the-plug-live-4/newspaper.html`)

## Demo video (<= 3 minutes)

Follow the Antigravity App Recording Order in `docs/DEMO_SCRIPT.md`, assemble clips to `<= 3:00`, upload to YouTube/Loom (public or unlisted), and attach the link in the submission form.

## Submit

- Public repo URL: `https://github.com/titodoni/rondamalam`
- SonarCloud project URL: `https://sonarcloud.io/project/overview?id=titodoni_rondamalam`
- Demo video URL (<= 3:00)
- Link to the 6.25h run log: `https://github.com/titodoni/rondamalam/blob/main/runs/soak-summary.md` & `runs/soak.jsonl`
- Tirion / Omega feedback form
- Bonus: X (`@SonarSource`, `@FutureAGI_`, `@WeMakeDevs`) and LinkedIn (`Sonar`, `Future AGI`, `WeMakeDevs`) posts
