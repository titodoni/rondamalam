# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** night-shift-v2-012-20261222T043653349Z
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Generated at:** 2026-12-22T04:39:42.946Z

## Summary

Fixed: 1; rejected: 0; needs human attention: 0; ranked issues: 12; skipped via memory: 7.

## Issues Fixed

- **BUILD-004** — [MAJOR/BUILD_TASK] `night-shift:build-task` at `lib/nudge/__tests__/store.test.ts` — Build unit test suite for Nudge localStorage store adapters
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis. (168.1s)

```diff
--- a/lib/nudge/__tests__/store.test.ts
+++ b/lib/nudge/__tests__/store.test.ts
@@ -1,1 +1,265 @@
+import { afterEach, describe, expect, it, vi } from "vitest"
+import {
+  announceChatSeen,
+  cooldownKey,
+  loadCooldown,
+  loadRecentNudges,
+  loadSentLog,
+  recordDeliveredNudge,
+  saveReceivedNudge,
+} from "../store"
+import { cooldownRemainingMs, isInCooldown } from "../cooldown"
+
+const NOW = 10_000_000
+const min = (n: number) => n * 60_000
+
+function makeStorage(initial: Record<string, string> = {}) {
+  const data = new Map(Object.entries(initial))
+  return {
+    data,
+    getItem: vi.fn((key: string) => data.get(key) ?? null),
+    setItem: vi.fn((key: string, value: string) => {
+      data.set(key, value)
+    }),
+    removeItem: vi.fn((key: string) => {
+      data.delete(key)
 ... (240 more diff lines)
```


## Issues Rejected and Why

- None.

## Skipped via Cross-Shift Memory

- **BUILD-003** — [CRITICAL/BUILD_TASK] `night-shift:build-task` at `lib/chat/__tests__/copy.test.ts` — Build unit test suite for plain-text conversation formatting and clipboard copy
  - Memory recall: unchanged file previously failed in `night-shift-v2-001-20261221T223154317Z` (Previously completed in shift night-shift-v2-001-20261221T223154317Z.).
- **BUILD-002** — [CRITICAL/BUILD_TASK] `night-shift:build-task` at `lib/crypto/__tests__/safetyNumber.test.ts` — Build unit test suite for cryptographic Safety Number generation
  - Memory recall: unchanged file previously failed in `pull-the-plug-live-4` (Previously completed in shift pull-the-plug-live-4.).
- **BUILD-001** — [CRITICAL/BUILD_TASK] `night-shift:build-task` at `lib/validation/__tests__/profile.test.ts` — Build unit test suite for profile and message validation rules
  - Memory recall: unchanged file previously failed in `night-shift-v2-004-20261222T001233523Z` (Previously completed in shift night-shift-v2-004-20261222T001233523Z.).
- **AaKYN9-Rd0qXonARwuoM** — [MAJOR/CODE_SMELL] `typescript:S6848` at `components/Dialog.tsx:58` — Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element.
  - Memory recall: unchanged file (sha256 `90d43e263a73`) previously failed in `night-shift-v2-006-20261222T011811846Z` (SonarQube quality gate is ERROR.).
- **AaKYN9-Bd0qXonARwuoI** — [MAJOR/CODE_SMELL] `typescript:S6845` at `components/friends/FriendListItem.tsx:47` — `tabIndex` should only be declared on interactive elements.
  - Memory recall: unchanged file (sha256 `a45eaba11ac8`) previously failed in `night-shift-v2-009-20261222T025710929Z` (SonarQube quality gate is ERROR.).
- **AaKZUgna23VFyXbglFjG** — [MAJOR/CODE_SMELL] `typescript:S6848` at `components/TitleBar.tsx:73` — Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element.
  - Memory recall: unchanged file (sha256 `148924fb77c8`) previously failed in `night-shift-build-002-20261221T163207713Z` (SonarQube quality gate is ERROR.).
- **AaKYN99Vd0qXonARwunx** — [MAJOR/BUG] `typescript:S9383` at `lib/friends/api.ts:192` — Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator.
  - Memory recall: unchanged file (sha256 `ea4b82df2a29`) previously failed in `night-shift-v2-011-20261222T040516600Z` (Could not read pre-fix SonarQube analysis: fetch failed).

## Needs Human Attention

- None.

## Triage Ranking

| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | BUILD-003 | CRITICAL | BUILD_TASK | yes | lib/chat/__tests__/copy.test.ts | night-shift:build-task | Build unit test suite for plain-text conversation formatting and clipboard copy |
| 2 | BUILD-002 | CRITICAL | BUILD_TASK | yes | lib/crypto/__tests__/safetyNumber.test.ts | night-shift:build-task | Build unit test suite for cryptographic Safety Number generation |
| 3 | BUILD-001 | CRITICAL | BUILD_TASK | yes | lib/validation/__tests__/profile.test.ts | night-shift:build-task | Build unit test suite for profile and message validation rules |
| 4 | AaKYN9-Rd0qXonARwuoM | MAJOR | CODE_SMELL | yes | components/Dialog.tsx:58 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 5 | AaKYN9-Bd0qXonARwuoI | MAJOR | CODE_SMELL | yes | components/friends/FriendListItem.tsx:47 | typescript:S6845 | `tabIndex` should only be declared on interactive elements. |
| 6 | AaKZUgna23VFyXbglFjG | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:73 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 7 | AaKYN99Vd0qXonARwunx | MAJOR | BUG | yes | lib/friends/api.ts:192 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 8 | BUILD-004 | MAJOR | BUILD_TASK | yes | lib/nudge/__tests__/store.test.ts | night-shift:build-task | Build unit test suite for Nudge localStorage store adapters |
| 9 | BUILD-005 | MAJOR | BUILD_TASK | yes | lib/supabase/__tests__/config-error.test.ts | night-shift:build-task | Build unit test suite for SupabaseConfigError formatting and metadata |
| 10 | AaKYN993d0qXonARwuoF | MAJOR | CODE_SMELL | yes | lib/updates/updates.ts:54 | typescript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 11 | AaKYN99wd0qXonARwuoD | MINOR | CODE_SMELL | yes | lib/nudge/cooldown.ts:48 | typescript:S7773 | Prefer `Number.NaN` over `NaN`. |
| 12 | AaKYN99od0qXonARwuoC | MINOR | CODE_SMELL | yes | lib/skin/contrast.ts:6 | typescript:S7773 | Prefer `Number.parseInt` over `parseInt`. |
