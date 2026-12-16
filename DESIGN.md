# DESIGN.md

Visual system reference for **PrepPulse** (`schemaVersion: 3`). This document describes *how things should look*; `UX_FLOWS.md` describes *how screens should behave*.

## Aesthetic direction & surfaces

The **Dnes** dashboard uses a light paper palette. The canvas is `#F3EFE6`, instrument surfaces are `#FAF8F4`, recessed cells are `#EAE5DB` and rules are `#D4CEC2`. Ink is `#141413` with `#636059` for secondary text. Signal orange `#C83E14` marks the pace needle, calorie overage and protein. Forest `#1A5E42` marks calorie intake, cobalt `#1D4E89` marks carbohydrates and ochre `#9A630A` marks fats.

On Dnes, Instrument Serif sets the date, Space Grotesk sets the UI and JetBrains Mono sets telemetry and numbers. Square borders separate the instrument, ledger and entry form. Calorie and macro bars use 30 and 20 segments respectively. The coach scale uses 25 ticks, the current rate and a labelled target band.

Other screens use the dual-theme **Obsidian Glass + Clean Light** token system in `src/app/styles.css`:

* **Dark theme (default):** `--bg: #090B10`, `--surface: #11151E`, `--elevated: #181E2B`, subtle top specular highlight on `.card-glass`, and radial phase-reactive ambient glow.
* **Light theme (`[data-theme="light"]` or system preference):** `--bg: #F4F6FA`, `--surface: #FFFFFF`, `--elevated: #EEF2F7`, crisp slate borders, and WCAG AA contrast across all text, badges, and macro bars.
* **Phase-reactive accent tokens (`data-phase`):**
  * `cut`: Emerald / Teal (`#10B981` → `#2DD4BF`)
  * `lean_bulk`: Indigo / Violet (`#6366F1` → `#A78BFA`)
  * `maintenance`: Sky / Cyan (`#0EA5E9` → `#38BDF8`)
* **Macro tokens:** Protein = Rose (`--macro-p`), Carbs = Sky (`--macro-c`), Fat = Amber (`--macro-f`).

## Typography scale

* **UI Sans:** `Inter` (with system fallback) for headings, labels, navigation, and explanatory copy.
* **Numeric Mono:** `JetBrains Mono` (`font-variant-numeric: tabular-nums`) via `.mono` on all primary metrics, weights, calories, macros, weekly rates, set inputs, and rest timers so numbers never jitter when values change.

| Role | Usage |
|---|---|
| Daily intake | Logged calories, fixed target, adaptive TDEE and remaining calories in `DailyIntakeCard` |
| Bento / Stat value (`.bento-val`) | Primary KPI numbers (`14d regresia`, `7v7 priemer`, `Relat. sila`, `e1RM`) |
| Eyebrow / Label (`.eyebrow`, `.bento-label`) | Compact uppercase context labels above metrics and cards |
| Supporting detail (`small`, `.bento-sub`) | Sample counts, date ranges, scientific citations — always readable contrast |

## Trend & status semantics

Colors are semantic in phase context, never hardcoded from `+` / `-` signs. Always route through helpers in `src/domain/trends.ts` (`classifyPhaseWeightTrend`, `classifyPhaseStrengthTrend`) and `src/domain/performance.ts` (`evaluateExerciseInPhase`):

* `status-good` / `trend-positive` — goal met in context (e.g. **maintaining strength during a Cut**, progressing in Lean Bulk, or weekly weight rate inside the target preset band).
* `status-warning` — caution / single-session dip / hold guard (`ZMENENÝ PRÍJEM`, `NEDODRŽANÝ CIEĽ`, `Mierny výkyv`).
* `status-danger` / `trend-negative` — risky trend (e.g. losing weight too fast in Cut, gaining too fast in Lean Bulk, repeated 2-session strength drop, or RED-S safety pause).
* `status-info` / `trend-neutral` — neutral or insufficient data (`ZBIERAME DÁTA`, `VYHODNOCUJEME ZMENU`).

Rules:

* Never rely on color alone — always pair color with a descriptive Slovak status badge or icon (`Sila udržaná`, `TEMPO V CIELI`, `BEZPEČNOSTNÁ PAUZA`).
* Every interactive control (buttons, segmented toggles, bottom nav tabs, set `✓` check buttons, inputs) must maintain at least **44px** touch height.

## Charts (`LineChart`)

* Use the shared SVG chart for the compact trend on Dnes and the detailed charts in Progres. Keep the line weight and axis labels readable at mobile and desktop widths.
* For weight, distinguish individual weigh-ins from the average of up to seven weigh-ins by line style and legend. The average for a given date stays consistent when switching between periods.
* Detailed charts support selecting a point by pointer or touch and browsing measurements with accessible previous and next buttons. Show the selected date and exact value in text.
* Show an empty state without a plot for zero measurements. Show the date and recorded value for one measurement.
* In print, keep the chart title, legend and selected period readable without fixed navigation or chart controls.
