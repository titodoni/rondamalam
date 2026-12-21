# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** pull-the-plug-demo
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Crash recovery:** Resumed 1 time(s) (latest at 2026-12-21T11:54:19.209Z) from saved Omega checkpoint without repeating completed steps.
- **Generated at:** 2026-12-21T11:56:33.875Z

## Summary

Fixed: 1; rejected: 0; needs human attention: 0; ranked issues: 12.

## Issues Fixed

- **AaKYN991d0qXonARwuoE** — [CRITICAL/BUG] `typescript:S2871` at `lib/realtime/presence.ts:228` — Provide a compare function that depends on "String.localeCompare", to reliably sort elements alphabetically.
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis. (133.9s)

```diff
--- a/lib/realtime/presence.ts
+++ b/lib/realtime/presence.ts
@@ -226,5 +226,5 @@
   const [topics, setTopics] = useState<Record<string, PresencePayload>>({})
   const conns = useRef(new Map<string, Connection>())
-  const idsKey = [...friendIds].sort().join(",")
+  const idsKey = [...friendIds].sort((a, b) => a.localeCompare(b)).join(",")
 
   // Open a channel for each new friend and close it for each one who left;
```


## Issues Rejected and Why

- None.

## Needs Human Attention

- None.

## Triage Ranking

| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | AaKYN991d0qXonARwuoE | CRITICAL | BUG | yes | lib/realtime/presence.ts:228 | typescript:S2871 | Provide a compare function that depends on "String.localeCompare", to reliably sort elements alphabetically. |
| 2 | AaKYN9-Id0qXonARwuoJ | MAJOR | BUG | yes | components/chat/ChatWindow.tsx:432 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 3 | AaKYN9-Rd0qXonARwuoM | MAJOR | CODE_SMELL | yes | components/Dialog.tsx:58 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 4 | AaKYN99-d0qXonARwuoG | MAJOR | CODE_SMELL | yes | components/friends/BuddyPanels.tsx:32 | typescript:S9379 | Remove this "autoFocus" attribute, as it can reduce usability and accessibility for users. |
| 5 | AaKYN99-d0qXonARwuoH | MAJOR | CODE_SMELL | yes | components/friends/BuddyPanels.tsx:105 | typescript:S9379 | Remove this "autoFocus" attribute, as it can reduce usability and accessibility for users. |
| 6 | AaKYN9-Bd0qXonARwuoI | MAJOR | CODE_SMELL | yes | components/friends/FriendListItem.tsx:47 | typescript:S6845 | `tabIndex` should only be declared on interactive elements. |
| 7 | AaKYN9-Qd0qXonARwuoK | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:49 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 8 | AaKYN9-Qd0qXonARwuoL | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:72 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 9 | AaKYN99Vd0qXonARwunx | MAJOR | BUG | yes | lib/friends/api.ts:192 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 10 | AaKYN993d0qXonARwuoF | MAJOR | CODE_SMELL | yes | lib/updates/updates.ts:54 | typescript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 11 | AaKYN99wd0qXonARwuoD | MINOR | CODE_SMELL | yes | lib/nudge/cooldown.ts:48 | typescript:S7773 | Prefer `Number.NaN` over `NaN`. |
| 12 | AaKYN99od0qXonARwuoC | MINOR | CODE_SMELL | yes | lib/skin/contrast.ts:6 | typescript:S7773 | Prefer `Number.parseInt` over `parseInt`. |
