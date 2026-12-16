# DESIGN.md

Visual system reference for **PrepPulse** (`schemaVersion: 3`). This document describes *how things should look*; `UX_FLOWS.md` describes *how screens should behave*.

## Aesthetic direction & surfaces

The **Dnes** dashboard uses an airy warm light palette. The page canvas is `#F2EFE9`, separated section blocks (`Denný cieľ`, `Tempo a korekcia`, `Trend hmotnosti`, `Večerný zápis`) use pure white `#FFFFFF` with soft `#E2DDD4` borders, `6px` radius, `24px` padding, and `24px` gaps. Form inputs use recessed `#F7F5F0` surfaces (`#FFFFFF` and `#111110` border on focus), while smooth progress tracks use `#ECE8E0`. Primary headings and numbers use `#111110`, value labels use `#4A4843`, and secondary captions use `#9A958C`. Forest `#1A5E42` marks calorie intake and the optimal pace zone, signal `#C83E14` marks calorie overage and protein, cobalt `#1D4E89` marks carbohydrates, and ochre `#9A630A` marks fats.

On Dnes, Space Grotesk sets all headings, labels, buttons, and copy in natural sentence case (never uppercase or monospace labels), while JetBrains Mono (`tabular-nums`) is reserved strictly for numbers. Calorie and macro bars use smooth `8px` solid fills, and the coach pace scale uses a single clean `6px` track with a centered optimal band and a single `#111110` indicator.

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
