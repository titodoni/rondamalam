# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** night-shift-build-008-20261221T202055802Z
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Generated at:** 2026-12-21T20:24:22.650Z

## Summary

Fixed: 0; rejected: 1; needs human attention: 0; ranked issues: 10; skipped via memory: 1.

## Issues Fixed

- None.

## Issues Rejected and Why

- **BUILD-003** — [MAJOR/BUILD_TASK] `night-shift:build-task` at `lib/chat/__tests__/copy.test.ts` — Build unit test suite for plain-text conversation formatting and clipboard copy
  - Reason: SonarQube quality gate is ERROR.. Change reverted: yes.
  - Failing gate conditions: `new_coverage=0.0 (threshold 80) [ERROR]`

## Skipped via Cross-Shift Memory

- **AaKZUgna23VFyXbglFjG** — [MAJOR/CODE_SMELL] `typescript:S6848` at `components/TitleBar.tsx:73` — Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element.
  - Memory recall: unchanged file (sha256 `148924fb77c8`) previously failed in `night-shift-build-002-20261221T163207713Z` (SonarQube quality gate is ERROR.).

## Needs Human Attention

- None.

## Triage Ranking

| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | AaKZUgna23VFyXbglFjG | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:73 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 2 | BUILD-003 | MAJOR | BUILD_TASK | yes | lib/chat/__tests__/copy.test.ts | night-shift:build-task | Build unit test suite for plain-text conversation formatting and clipboard copy |
| 3 | BUILD-002 | MAJOR | BUILD_TASK | yes | lib/crypto/__tests__/safetyNumber.test.ts | night-shift:build-task | Build unit test suite for cryptographic Safety Number generation |
| 4 | AaKYN99Vd0qXonARwunx | MAJOR | BUG | yes | lib/friends/api.ts:192 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 5 | AaKYN993d0qXonARwuoF | MAJOR | CODE_SMELL | yes | lib/updates/updates.ts:54 | typescript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 6 | BUILD-001 | MAJOR | BUILD_TASK | yes | lib/validation/__tests__/profile.test.ts | night-shift:build-task | Build unit test suite for profile and message validation rules |
| 7 | BUILD-004 | MINOR | BUILD_TASK | yes | lib/nudge/__tests__/store.test.ts | night-shift:build-task | Build unit test suite for Nudge localStorage store adapters |
| 8 | AaKYN99wd0qXonARwuoD | MINOR | CODE_SMELL | yes | lib/nudge/cooldown.ts:48 | typescript:S7773 | Prefer `Number.NaN` over `NaN`. |
| 9 | AaKYN99od0qXonARwuoC | MINOR | CODE_SMELL | yes | lib/skin/contrast.ts:6 | typescript:S7773 | Prefer `Number.parseInt` over `parseInt`. |
| 10 | BUILD-005 | MINOR | BUILD_TASK | yes | lib/supabase/__tests__/config-error.test.ts | night-shift:build-task | Build unit test suite for SupabaseConfigError formatting and metadata |
