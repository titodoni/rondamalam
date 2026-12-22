# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** night-shift-v2-002-20261221T230711663Z
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Generated at:** 2026-12-21T23:09:40.793Z

## Summary

Fixed: 1; rejected: 0; needs human attention: 0; ranked issues: 18; skipped via memory: 2.

## Issues Fixed

- **AaKYN99Td0qXonARwunw** — [CRITICAL/BUG] `typescript:S2871` at `lib/friends/profileMerge.ts:19` — Provide a compare function that depends on "String.localeCompare", to reliably sort elements alphabetically.
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis. (147.8s)

```diff
--- a/lib/friends/profileMerge.ts
+++ b/lib/friends/profileMerge.ts
@@ -17,5 +17,5 @@
 /** Splits ids into `in` filters Realtime accepts, sorted so the same set gives the same filters. */
 export function profileFilters(ids: readonly string[]): string[] {
-  const sorted = [...new Set(ids)].sort()
+  const sorted = [...new Set(ids)].sort((a, b) => a.localeCompare(b))
   const out: string[] = []
   for (let i = 0; i < sorted.length; i += PROFILE_FILTER_MAX) {
```


## Issues Rejected and Why

- None.

## Skipped via Cross-Shift Memory

- **BUILD-003** — [CRITICAL/BUILD_TASK] `night-shift:build-task` at `lib/chat/__tests__/copy.test.ts` — Build unit test suite for plain-text conversation formatting and clipboard copy
  - Memory recall: unchanged file previously failed in `night-shift-v2-001-20261221T223154317Z` (Previously completed in shift night-shift-v2-001-20261221T223154317Z.).
- **BUILD-002** — [CRITICAL/BUILD_TASK] `night-shift:build-task` at `lib/crypto/__tests__/safetyNumber.test.ts` — Build unit test suite for cryptographic Safety Number generation
  - Memory recall: unchanged file previously failed in `pull-the-plug-live-4` (Previously completed in shift pull-the-plug-live-4.).

## Needs Human Attention

- None.

## Triage Ranking

| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | BUILD-003 | CRITICAL | BUILD_TASK | yes | lib/chat/__tests__/copy.test.ts | night-shift:build-task | Build unit test suite for plain-text conversation formatting and clipboard copy |
| 2 | BUILD-002 | CRITICAL | BUILD_TASK | yes | lib/crypto/__tests__/safetyNumber.test.ts | night-shift:build-task | Build unit test suite for cryptographic Safety Number generation |
| 3 | AaKYN99Td0qXonARwunw | CRITICAL | BUG | yes | lib/friends/profileMerge.ts:19 | typescript:S2871 | Provide a compare function that depends on "String.localeCompare", to reliably sort elements alphabetically. |
| 4 | AaKYN991d0qXonARwuoE | CRITICAL | BUG | yes | lib/realtime/presence.ts:228 | typescript:S2871 | Provide a compare function that depends on "String.localeCompare", to reliably sort elements alphabetically. |
| 5 | BUILD-001 | CRITICAL | BUILD_TASK | yes | lib/validation/__tests__/profile.test.ts | night-shift:build-task | Build unit test suite for profile and message validation rules |
| 6 | AaKYN9-Id0qXonARwuoJ | MAJOR | BUG | yes | components/chat/ChatWindow.tsx:432 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 7 | AaKYN9-Rd0qXonARwuoM | MAJOR | CODE_SMELL | yes | components/Dialog.tsx:58 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 8 | AaKYN99-d0qXonARwuoG | MAJOR | CODE_SMELL | yes | components/friends/BuddyPanels.tsx:32 | typescript:S9379 | Remove this "autoFocus" attribute, as it can reduce usability and accessibility for users. |
| 9 | AaKauuexOd6xvA3GVR5b | MAJOR | CODE_SMELL | yes | components/friends/BuddyPanels.tsx:105 | typescript:S9379 | Remove this "autoFocus" attribute, as it can reduce usability and accessibility for users. |
| 10 | AaKYN9-Bd0qXonARwuoI | MAJOR | CODE_SMELL | yes | components/friends/FriendListItem.tsx:47 | typescript:S6845 | `tabIndex` should only be declared on interactive elements. |
| 11 | AaKYN9-Qd0qXonARwuoK | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:49 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 12 | AaKZUgna23VFyXbglFjG | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:72 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 13 | AaKYN99Vd0qXonARwunx | MAJOR | BUG | yes | lib/friends/api.ts:192 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 14 | BUILD-004 | MAJOR | BUILD_TASK | yes | lib/nudge/__tests__/store.test.ts | night-shift:build-task | Build unit test suite for Nudge localStorage store adapters |
| 15 | BUILD-005 | MAJOR | BUILD_TASK | yes | lib/supabase/__tests__/config-error.test.ts | night-shift:build-task | Build unit test suite for SupabaseConfigError formatting and metadata |
| 16 | AaKYN993d0qXonARwuoF | MAJOR | CODE_SMELL | yes | lib/updates/updates.ts:54 | typescript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 17 | AaKYN99wd0qXonARwuoD | MINOR | CODE_SMELL | yes | lib/nudge/cooldown.ts:48 | typescript:S7773 | Prefer `Number.NaN` over `NaN`. |
| 18 | AaKYN99od0qXonARwuoC | MINOR | CODE_SMELL | yes | lib/skin/contrast.ts:6 | typescript:S7773 | Prefer `Number.parseInt` over `parseInt`. |
