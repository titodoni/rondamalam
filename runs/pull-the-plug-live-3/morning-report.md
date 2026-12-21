# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** pull-the-plug-live-3
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Crash recovery:** Resumed 1 time(s) (latest at 2026-12-21T12:58:54.545Z) from saved Omega checkpoint without repeating completed steps; restored interrupted snapshot for AaKYN9-Bd0qXonARwuoI.
- **Generated at:** 2026-12-21T13:00:59.119Z

## Summary

Fixed: 1; rejected: 0; needs human attention: 0; ranked issues: 7.

## Issues Fixed

- **AaKYN9-Bd0qXonARwuoI** — [MAJOR/CODE_SMELL] `typescript:S6845` at `components/friends/FriendListItem.tsx:47` — `tabIndex` should only be declared on interactive elements.
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis. (124.0s)

```diff
--- a/components/friends/FriendListItem.tsx
+++ b/components/friends/FriendListItem.tsx
@@ -45,4 +45,5 @@
     <li
       className={`ym-row${upForChat ? " ym-up-for-chat" : ""}${shaking ? " ym-shake" : ""}${presence === "offline" ? " ym-offline" : ""} flex cursor-pointer items-center gap-1.5 px-2 py-0.5`}
+      role="button"
       tabIndex={0}
       aria-label={`${friend.displayName}, ${presence}${unread ? `, ${unread} waiting` : ""}${nudgeBadge ? `, ${nudgeBadge} missed ${nudgeBadge === 1 ? "Buzz" : "Buzzes"}` : ""}${upForChat ? ", up for chat" : ""}. Press Enter to chat.`}
```


## Issues Rejected and Why

- None.

## Needs Human Attention

- None.

## Triage Ranking

| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | AaKYN9-Bd0qXonARwuoI | MAJOR | CODE_SMELL | yes | components/friends/FriendListItem.tsx:47 | typescript:S6845 | `tabIndex` should only be declared on interactive elements. |
| 2 | AaKYN9-Qd0qXonARwuoK | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:49 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 3 | AaKYN9-Qd0qXonARwuoL | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:72 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 4 | AaKYN99Vd0qXonARwunx | MAJOR | BUG | yes | lib/friends/api.ts:192 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 5 | AaKYN993d0qXonARwuoF | MAJOR | CODE_SMELL | yes | lib/updates/updates.ts:54 | typescript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 6 | AaKYN99wd0qXonARwuoD | MINOR | CODE_SMELL | yes | lib/nudge/cooldown.ts:48 | typescript:S7773 | Prefer `Number.NaN` over `NaN`. |
| 7 | AaKYN99od0qXonARwuoC | MINOR | CODE_SMELL | yes | lib/skin/contrast.ts:6 | typescript:S7773 | Prefer `Number.parseInt` over `parseInt`. |
