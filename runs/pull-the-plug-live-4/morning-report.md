# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** pull-the-plug-live-4
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Crash recovery:** Resumed 1 time(s) (latest at 2026-12-21T22:43:38.228Z) from saved Omega checkpoint without repeating completed steps; restored interrupted snapshot for BUILD-002.
- **Generated at:** 2026-12-21T22:46:59.580Z

## Summary

Fixed: 1; rejected: 0; needs human attention: 0; ranked issues: 18; skipped via memory: 1.

## Issues Fixed

- **BUILD-002** — [CRITICAL/BUILD_TASK] `night-shift:build-task` at `lib/crypto/__tests__/safetyNumber.test.ts` — Build unit test suite for cryptographic Safety Number generation
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis. (200.6s)

```diff
--- a/lib/crypto/__tests__/safetyNumber.test.ts
+++ b/lib/crypto/__tests__/safetyNumber.test.ts
@@ -1,1 +1,70 @@
+import { describe, it, expect } from "vitest"
+import sodium from "libsodium-wrappers"
+import { safetyNumber } from "../safetyNumber"
+
+// BUILD-002: unit tests for the Safety Number, with real libsodium keypairs
+// (base64url, no padding — the same encoding the app stores in its text columns).
+
+const B64 = sodium.base64_variants.URLSAFE_NO_PADDING
+
+async function realPublicKey(): Promise<string> {
+  await sodium.ready
+  const kp = sodium.crypto_box_keypair()
+  return sodium.to_base64(kp.publicKey, B64)
+}
+
+// A base64url string that decodes to `length` pseudo-random bytes.
+async function keyOfLength(length: number): Promise<string> {
+  await sodium.ready
+  return sodium.to_base64(sodium.randombytes_buf(length), B64)
+}
+
+describe("safetyNumber", () => {
+  it("is 30 digits in six 5-digit space-separated groups", async () => {
+    const a = await realPublicKey()
+    const b = await realPublicKey()
 ... (45 more diff lines)
```


## Issues Rejected and Why

- None.

## Skipped via Cross-Shift Memory

- **BUILD-003** — [CRITICAL/BUILD_TASK] `night-shift:build-task` at `lib/chat/__tests__/copy.test.ts` — Build unit test suite for plain-text conversation formatting and clipboard copy
  - Memory recall: unchanged file previously failed in `night-shift-v2-001-20261221T223154317Z` (Previously completed in shift night-shift-v2-001-20261221T223154317Z.).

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
