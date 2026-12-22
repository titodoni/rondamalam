# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** night-shift-buzz-001-20261221T153441899Z
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Generated at:** 2026-12-21T15:38:33.802Z

## Summary

Fixed: 0; rejected: 1; needs human attention: 0; ranked issues: 6.

## Issues Fixed

- None.

## Issues Rejected and Why

- **AaKYN9-Qd0qXonARwuoK** — [MAJOR/CODE_SMELL] `typescript:S6848` at `components/TitleBar.tsx:49` — Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element.
  - Reason: SonarQube quality gate is ERROR.. Change reverted: yes.
  - Failing gate conditions: `new_coverage=0.0 (threshold 80) [ERROR]`

## Needs Human Attention

- None.

## Triage Ranking

| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | AaKYN9-Qd0qXonARwuoK | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:49 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 2 | AaKYN9-Qd0qXonARwuoL | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:72 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 3 | AaKYN99Vd0qXonARwunx | MAJOR | BUG | yes | lib/friends/api.ts:192 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 4 | AaKYN993d0qXonARwuoF | MAJOR | CODE_SMELL | yes | lib/updates/updates.ts:54 | typescript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 5 | AaKYN99wd0qXonARwuoD | MINOR | CODE_SMELL | yes | lib/nudge/cooldown.ts:48 | typescript:S7773 | Prefer `Number.NaN` over `NaN`. |
| 6 | AaKYN99od0qXonARwuoC | MINOR | CODE_SMELL | yes | lib/skin/contrast.ts:6 | typescript:S7773 | Prefer `Number.parseInt` over `parseInt`. |
