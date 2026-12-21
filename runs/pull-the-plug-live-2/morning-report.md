# Morning SonarQube Fix Report

> **Live mode:** Issues fetched from SonarQube (https://sonarcloud.io, project titodoni_buzz).

- **Run:** pull-the-plug-live-2
- **Workspace:** /home/tito/tirion/.omega-state/targets/buzz
- **Project:** titodoni_buzz
- **Issue source:** sonar
- **Mode:** live
- **Omega model:** scripted-nightly-sonar-fixer
- **Crash recovery:** Resumed 3 time(s) (latest at 2026-12-21T12:45:08.158Z) from saved Omega checkpoint without repeating completed steps; restored interrupted snapshot for AaKYN9-Rd0qXonARwuoM, AaKYN9-Rd0qXonARwuoM, AaKYN9-Rd0qXonARwuoM.
- **Generated at:** 2026-12-21T12:47:28.651Z

## Summary

Fixed: 1; rejected: 0; needs human attention: 0; ranked issues: 10.

## Issues Fixed

- **AaKYN9-Rd0qXonARwuoM** — [MAJOR/CODE_SMELL] `typescript:S6848` at `components/Dialog.tsx:58` — Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element.
  - Gate: **OK** (live): SonarQube quality gate passed after a fresh analysis. (139.8s)

```diff
--- a/components/Dialog.tsx
+++ b/components/Dialog.tsx
@@ -25,41 +25,45 @@
 }) {
   const boxRef = useRef<HTMLDivElement>(null)
-  const titleId = useId()
-  // Callers pass a new function each render; keep the latest without re-running the effect.
-  const onCloseRef = useRef(onClose)
-  useEffect(() => {
-    onCloseRef.current = onClose
-  }, [onClose])
-  useEffect(() => {
-    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
-    const box = boxRef.current
-    const first = box?.querySelector<HTMLElement>("[data-autofocus]") ?? box?.querySelector<HTMLElement>(FOCUSABLE)
-    first?.focus()
-    const onKey = (e: KeyboardEvent) => {
-      if (e.key === "Escape") {
-        e.preventDefault()
-        onCloseRef.current()
-      } else if (e.key === "Tab" && box) {
-        const items = Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE))
-        if (items.length === 0) return
-        const at = document.activeElement instanceof HTMLElement ? items.indexOf(document.activeElement) : -1
-        const next = e.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at + 1) % items.length
-        e.preventDefault()
-        items[next].focus()
-      }
 ... (57 more diff lines)
```


## Issues Rejected and Why

- None.

## Needs Human Attention

- None.

## Triage Ranking

| Rank | Issue | Severity | Type | Safe? | Location | Rule | Message |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | AaKYN9-Rd0qXonARwuoM | MAJOR | CODE_SMELL | yes | components/Dialog.tsx:58 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 2 | AaKYN99-d0qXonARwuoG | MAJOR | CODE_SMELL | yes | components/friends/BuddyPanels.tsx:32 | typescript:S9379 | Remove this "autoFocus" attribute, as it can reduce usability and accessibility for users. |
| 3 | AaKYN99-d0qXonARwuoH | MAJOR | CODE_SMELL | yes | components/friends/BuddyPanels.tsx:105 | typescript:S9379 | Remove this "autoFocus" attribute, as it can reduce usability and accessibility for users. |
| 4 | AaKYN9-Bd0qXonARwuoI | MAJOR | CODE_SMELL | yes | components/friends/FriendListItem.tsx:47 | typescript:S6845 | `tabIndex` should only be declared on interactive elements. |
| 5 | AaKYN9-Qd0qXonARwuoK | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:49 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 6 | AaKYN9-Qd0qXonARwuoL | MAJOR | CODE_SMELL | yes | components/TitleBar.tsx:72 | typescript:S6848 | Avoid non-native interactive elements. If using native HTML is not possible, add an appropriate role and support for tabbing, mouse, keyboard, and touch inputs to an interactive content element. |
| 7 | AaKYN99Vd0qXonARwunx | MAJOR | BUG | yes | lib/friends/api.ts:192 | typescript:S9383 | Promises must be awaited, end with a call to .catch, end with a call to .then with a rejection handler or be explicitly marked as ignored with the `void` operator. |
| 8 | AaKYN993d0qXonARwuoF | MAJOR | CODE_SMELL | yes | lib/updates/updates.ts:54 | typescript:S8786 | Simplify this regular expression to reduce its runtime, as it has super-linear performance due to backtracking. |
| 9 | AaKYN99wd0qXonARwuoD | MINOR | CODE_SMELL | yes | lib/nudge/cooldown.ts:48 | typescript:S7773 | Prefer `Number.NaN` over `NaN`. |
| 10 | AaKYN99od0qXonARwuoC | MINOR | CODE_SMELL | yes | lib/skin/contrast.ts:6 | typescript:S7773 | Prefer `Number.parseInt` over `parseInt`. |
