# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** night-shift-v2-004-20261222T001233523Z
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Generated at:** 2026-12-22T00:15:42.670Z

## Summary

Fixed: 1; rejected: 0; needs human attention: 0; ranked issues: 16; skipped via memory: 2.

## Issues Fixed

- **BUILD-001** — [CRITICAL/BUILD_TASK] `night-shift:build-task` at `lib/validation/__tests__/profile.test.ts` — Build unit test suite for profile and message validation rules
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis. (187.5s)

```diff
--- a/lib/validation/__tests__/profile.test.ts
+++ b/lib/validation/__tests__/profile.test.ts
@@ -1,1 +1,143 @@
+import { describe, it, expect } from "vitest";
+import {
+  AVATAR_MAX_BYTES,
+  AVATAR_TYPES,
+  DEFAULT_DISPLAY_NAME,
+  DISPLAY_NAME_MAX,
+  MESSAGE_BODY_MAX,
+  NOW_PLAYING_MAX,
+  PASSWORD_MAX,
+  PASSWORD_MIN,
+  STATUS_MAX,
+  checkAvatar,
+  displayNameFromEmail,
+  isValidDisplayName,
+  isValidEmail,
+  isValidMessageBody,
+  isValidNowPlaying,
+  isValidPassword,
+  isValidStatus,
+} from "../profile";
+
+describe("isValidEmail", () => {
+  it("accepts local@domain", () => {
+    expect(isValidEmail("a@b")).toBe(true);
+    expect(isValidEmail("user.name+tag@example.com")).toBe(true);
 ... (118 more diff lines)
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
| 3 | BUILD-001 | CRITICAL | BUILD_TASK | yes | lib/validation/__tests__/profile.test.ts | night-shift:build-task | Build unit test suite for profile and message validation rules |
| 4 | AaKYN9-Id0qXonARwuoJ | MAJOR | BUG | yes | components/chat/ChatWindow.tsx:432 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 5 | AaKYN9-Rd0qXonARwuoM | MAJOR | CODE_SMELL | yes | components/Dialog.tsx:58 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 6 | AaKYN99-d0qXonARwuoG | MAJOR | CODE_SMELL | yes | components/friends/BuddyPanels.tsx:32 | typescript:S9379 | Remove this "autoFocus" attribute, as it can reduce usability and accessibility for users. |
| 7 | AaKauuexOd6xvA3GVR5b | MAJOR | CODE_SMELL | yes | components/friends/BuddyPanels.tsx:105 | typescript:S9379 | Remove this "autoFocus" attribute, as it can reduce usability and accessibility for users. |
| 8 | AaKYN9-Bd0qXonARwuoI | MAJOR | CODE_SMELL | yes | components/friends/FriendListItem.tsx:47 | typescript:S6845 | `tabIndex` should only be declared on interactive elements. |
| 9 | AaKYN9-Qd0qXonARwuoK | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:49 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 10 | AaKZUgna23VFyXbglFjG | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:72 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 11 | AaKYN99Vd0qXonARwunx | MAJOR | BUG | yes | lib/friends/api.ts:192 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 12 | BUILD-004 | MAJOR | BUILD_TASK | yes | lib/nudge/__tests__/store.test.ts | night-shift:build-task | Build unit test suite for Nudge localStorage store adapters |
| 13 | BUILD-005 | MAJOR | BUILD_TASK | yes | lib/supabase/__tests__/config-error.test.ts | night-shift:build-task | Build unit test suite for SupabaseConfigError formatting and metadata |
| 14 | AaKYN993d0qXonARwuoF | MAJOR | CODE_SMELL | yes | lib/updates/updates.ts:54 | typescript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 15 | AaKYN99wd0qXonARwuoD | MINOR | CODE_SMELL | yes | lib/nudge/cooldown.ts:48 | typescript:S7773 | Prefer `Number.NaN` over `NaN`. |
| 16 | AaKYN99od0qXonARwuoC | MINOR | CODE_SMELL | yes | lib/skin/contrast.ts:6 | typescript:S7773 | Prefer `Number.parseInt` over `parseInt`. |
