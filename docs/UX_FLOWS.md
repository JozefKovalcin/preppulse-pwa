# UX_FLOWS.md

Interaction flows for **PrepPulse** (`schemaVersion: 3`).

## 1. Daily target & 10-second evening log (`Dnes`)

Goal:
Show the unified daily calorie and macro target (same target every day) and let the user record their end-of-day totals from *Kalorické Tabuľky* in under 10 seconds.

Primary fields (5 inputs only + date selector):

* `Ranná váha (kg)`
* `Kalórie spolu (kcal)`
* `Proteín (g)`
* `Sacharidy (g)`
* `Tuky (g)`

UX requirements:

* Show saved weigh-ins on Dnes with an interactive range toggle (`7D`, `14D` default, active phase `Cut`, and `Vlastné` `Od`/`Do`), average `kcal / P / S / T` for the selected period, latest measurement date, and weight change in kg formatted with Slovak decimal commas.
* Display live calories and P/S/T totals with smooth progress bars against `dailyTargets`, plus rolling Adaptive TDEE when enough data exists. The weight chart updates after a successful save.
* Switch days directly from the shared 7-day `DayStrip` at the top of `Dnes` (rolling 7 days ending today, status dots for logged days, week steppers, native date jump, and `Dnes` return button). Selecting a historical day keeps `DayStrip` and `DailyIntakeCard` visible alongside the directly open edit form.
* Show the instrument panel and sticky five-field form side by side from 768 px. On mobile, **Zapísať dnešný deň** opens the same form in a bottom dialog. The close button and Escape return to the dashboard with the draft intact.
* Manually entered or already saved `Kalórie spolu` stay locked while editing P/S/T macros; auto-calculation `round(P*4 + S*4 + T*9)` runs only when `Kalórie spolu` is empty. When manual calories differ from macro calories, show a subtle `Z makier: X kcal · Použiť` hint.
* Provide 1-click `↺ Včerajšok` to pre-fill yesterday's intake (locking copied calories as manual).
* Confirm saves via non-blocking Toast and clear validation alerts on out-of-range numbers.

## 2. Evidence-based phase coach flow (`Dnes`)

Goal:
Provide safe, science-backed calorie adjustments across `Cut`, `Lean Bulk`, and `Maintenance` without ever changing targets silently.

UX requirements:

* Compute 14-day OLS linear regression (`hlavné tempo`), 7v7 short-term rate, and 21-day check rate anchored to the latest recorded entry (`<= today`).
* Enforce safety guards in priority order: RED-S warning pause, stale data (`> 7d`), water fluctuation pause, minimum data requirement (`>= 4` weights & `>= 5` calorie days in each of the last two weeks), 7-day rejected-decision cooldown, `< 14d` target-change stabilization window, week-to-week intake shift (`>= 100 kcal`), and `10%` target adherence guard (with emergency fast-loss override in `Cut`).
* In `Cut`, request a 1-click weekly recovery check (`Regenerácia OK` vs. `Horšia / pád sily`) before recommending a deeper deficit.
* Respect `calorieFloorKcal` and preserve protein/fat minimums when adjusting carbs.
* In `Tempo a korekcia`, display the next evaluation countdown/date, show `Ponechať X kcal (úprava nie je potrebná)` when holding, and require explicit user confirmation (`Použiť návrh` vs. `Ponechať aktuálny`) inside a highlighted proposal block when an adjustment is recommended.
* When the 14-day coach is holding/waiting and at least 5 days have passed since the last target change, evaluate a local short-term **early signal** (`src/domain/earlyCoachSignal.ts`) over the last 4–6 days: filter 1-day water spikes (`> 0.8%`), catch calorie adherence drift (`>= 100 kcal`), and forward-simulate `evaluatePhaseCoach` with strength context. When eligible, surface a subtle `Upraviť na X kcal už teraz` action that applies a new `TargetPeriod` and resets the stabilization window.

## 3. RP Hypertrophy-style training flow (`Tréning`)

Goal:
Eliminate gym scrolling and friction with 1-tap workout templates, horizontal exercise pills, instant set check-ins, and fast exercise swapping.

UX requirements:

* Never block logging with a weekday rest-day gate.
* Pre-select and badge the next template in cyclic rotation (`Na rade`) based on the last completed workout's `templateId`, while allowing 1-tap switch to any template or past date via the shared 7-day `DayStrip` (showing dots for days with completed sets and keeping its selected date independent from `Dnes`).
* Show the active exercise position next to the auto-starting rest timer (`1:30 / 2:00 / 3:00`). Give the exercise buttons their own row. Template and exercise buttons wrap on desktop and scroll within their rows on mobile.
* Render one active exercise card at a time with pre-filled values from the previous session, `1..12` sets (`+ Pridať sériu` / `− Odobrať sériu`), and 1-tap `✓` set completion that immediately persists `TopSet` (or deletes `TopSet` if all sets are unchecked).
* Show a phase-aware strength banner comparing the **best completed set** against both the previous session and `phaseStartedAtDate` baseline (in `Cut`, maintained strength renders green `Sila udržaná`).
* Provide a slide-up `ExerciseSwapSheet` with diacritic-insensitive search, muscle-group filter pills, inline custom exercise creation, and scope toggle (`Iba dnes` vs. `Uložiť aj do šablóny`).

## 4. Phase progress flow (`Progres`)

Goal:
Make body-weight pace and relative/phase strength immediately legible.

* **Hmotnosť a výživa** shows weight and its rolling average, the 14-day pace and week-over-week comparison, daily calorie intake, and reference bands for each phase.
* **Výkon** shows the exercise selector, best-set `e1RM` history and phase strength summary. Relative strength covers the current phase.
* Both views use the same selected chart period (`14 dní`, `30 dní`, `90 dní`, `Všetko`). Switching views retains the range and manually selected exercise.

## 5. Profile, Denník & PrepPilot import flow (`Profil`)

Goal:
Centralize phase setup, template/exercise management, historical log editing, and safe PrepPilot / JSON data portability.

Sections & requirements:

* **Fáza a výživa:** Switch `Cut / Lean Bulk / Maintenance` + scientific preset (updating `phaseStartedAtDate` on phase change with an explicit notice), edit unified daily targets & `calorieFloorKcal`, optionally preview RMR/TDEE estimates (`Použiť vypočítané ciele` pre-fills without silently saving), and toggle `waterFluctuation` / `redWarningSigns`.
* **Import a export:** Single file upload accepting `PrepPilot.html`, `PrepPilot-data.csv`, or `.json` backups. Always display a record-count confirmation summary (`Zlúčiť dáta` / `Zrušiť`, plus `Nahradiť všetko` option for local Offline JSON) before writing; cloud imports always use batched merge/upsert without deleting unrelated collections.
* **Denník záznamov:** Chronological table (`Dátum, kg, kcal, P, S, T`) with `Upraviť` (jumps to `Dnes` on that date) and `Zmazať`.
* **Šablóny, cviky, vzhľad a účet:** Add, rename, reorder, or delete workout templates; add or archive exercises; switch theme (`Tmavá / Svetlá / Systém`); merge local Offline data into Google Cloud when available; reset local data (with confirmation) or sign out.
