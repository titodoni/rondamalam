# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_rondamalam).

- **Run:** live-demo-2
- **Workspace:** /home/tito/tirion
- **Project:** titodoni_rondamalam
- **Issue source:** sonar
- **Mode:** live
- **Generated at:** 2026-12-17T03:16:49.652Z

## Summary

Fixed: 3; rejected: 1; needs human attention: 0; ranked issues: 4.

## Issues Fixed

- **AaKB4qdatuvjk8BbzUJI** — [MAJOR/CODE_SMELL] `javascript:S8786` at `src/config.js:31` — Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking.
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis.
- **AaKB4qdatuvjk8BbzUJJ** — [MAJOR/CODE_SMELL] `javascript:S8786` at `src/config.js:64` — Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking.
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis.
- **AaKB4qdXtuvjk8BbzUJH** — [MAJOR/CODE_SMELL] `javascript:S8786` at `src/gate.js:13` — Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking.
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis.

## Issues Rejected and Why

- **AaKB4qb9tuvjk8BbzUJG** — [MAJOR/CODE_SMELL] `javascript:S8786` at `src/sonar.js:71` — Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking.
  - Reason: SonarQube analysis command failed (exited with code 1).. Change reverted: yes.

## Needs Human Attention

- None.

## Triage Ranking

| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | AaKB4qdatuvjk8BbzUJI | MAJOR | CODE_SMELL | yes | src/config.js:31 | javascript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 2 | AaKB4qdatuvjk8BbzUJJ | MAJOR | CODE_SMELL | yes | src/config.js:64 | javascript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 3 | AaKB4qdXtuvjk8BbzUJH | MAJOR | CODE_SMELL | yes | src/gate.js:13 | javascript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 4 | AaKB4qb9tuvjk8BbzUJG | MAJOR | CODE_SMELL | yes | src/sonar.js:71 | javascript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
