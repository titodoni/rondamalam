# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** night-shift-build-001-20261221T155327623Z
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Generated at:** 2026-12-21T15:57:06.803Z

## Summary

Fixed: 0; rejected: 1; needs human attention: 0; ranked issues: 9.

## Issues Fixed

- None.

## Issues Rejected and Why

- **BUILD-003** — [MAJOR/BUILD_TASK] `night-shift:build-task` at `lib/chat/__tests__/copy.test.ts` — Build unit test suite for plain-text conversation formatting and clipboard copy
  - Reason: SonarQube quality gate is ERROR.. Change reverted: yes.
  - Failing gate conditions: `new_coverage=0.0 (threshold 80) [ERROR]`

## Needs Human Attention

- None.

## Triage Ranking

| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | BUILD-003 | MAJOR | BUILD_TASK | yes | lib/chat/__tests__/copy.test.ts | night-shift:build-task | Build unit test suite for plain-text conversation formatting and clipboard copy |
| 2 | BUILD-002 | MAJOR | BUILD_TASK | yes | lib/crypto/__tests__/safetyNumber.test.ts | night-shift:build-task | Build unit test suite for cryptographic Safety Number generation |
| 3 | AaKYN99Vd0qXonARwunx | MAJOR | BUG | yes | lib/friends/api.ts:192 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 4 | AaKYN993d0qXonARwuoF | MAJOR | CODE_SMELL | yes | lib/updates/updates.ts:54 | typescript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 5 | BUILD-001 | MAJOR | BUILD_TASK | yes | lib/validation/__tests__/profile.test.ts | night-shift:build-task | Build unit test suite for profile and message validation rules |
| 6 | BUILD-004 | MINOR | BUILD_TASK | yes | lib/nudge/__tests__/store.test.ts | night-shift:build-task | Build unit test suite for Nudge localStorage store adapters |
| 7 | AaKYN99wd0qXonARwuoD | MINOR | CODE_SMELL | yes | lib/nudge/cooldown.ts:48 | typescript:S7773 | Prefer `Number.NaN` over `NaN`. |
| 8 | AaKYN99od0qXonARwuoC | MINOR | CODE_SMELL | yes | lib/skin/contrast.ts:6 | typescript:S7773 | Prefer `Number.parseInt` over `parseInt`. |
| 9 | BUILD-005 | MINOR | BUILD_TASK | yes | lib/supabase/__tests__/config-error.test.ts | night-shift:build-task | Build unit test suite for SupabaseConfigError formatting and metadata |
